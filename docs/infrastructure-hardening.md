# FLOW infrastructure and communication layer

Parts 8–10 use a transactional PostgreSQL outbox/worker pattern. The web application records a tenant-scoped job, and the worker claims it atomically, marks it `PROCESSING`, retries with exponential backoff, and eventually marks it `SUCCEEDED` or `DEAD`. This is compatible with replacing the transport with Redis or a managed queue without changing the business payloads.

## Documents and storage

- A document is registered before bytes are uploaded. Its key is immutable and tenant-scoped: `organizations/{organizationId}/documents/{documentId}/v{version}`.
- The browser validates extension, MIME type, size, magic bytes, and SHA-256 before registration. The server validates the metadata again and signs both `content-type` and `x-amz-meta-sha256` into the short-lived S3 PUT request.
- Direct bucket access must remain disabled. Download authorization always checks the active organization, permission, document lifecycle, and document access policy before producing a five-minute signed GET URL.
- Upload confirmation creates `VIRUS_SCAN`, `OCR`, and `AI_ANALYSIS` jobs only after object storage confirms the upload. A production worker requires `CLAMAV_URL` to approve a document; without it, the document remains in a scanner-pending state rather than being silently trusted.
- OCR is provider-agnostic (`OCR_PROVIDER_URL` and optional `OCR_PROVIDER_TOKEN`). Raw extraction, bounding-box data, confidence, and model version are retained in document metadata for later review. OCR never authorizes a payment.
- `DocumentAccessLog` records user, action, client IP, device/user-agent, and timestamp. Archive and soft-delete preserve the audit history.

The bucket CORS policy must allow only `NEXT_PUBLIC_APP_URL`, only `PUT`, `GET`, and `HEAD`, and only the request headers `content-type` and `x-amz-meta-sha256`. Require bucket-side encryption, versioning, private ACLs, lifecycle cleanup of abandoned uploads, and a separate quarantine prefix.

## Notifications and email

- In-app notifications are user and organization scoped. Preferences control in-app, email, and future push channels at immediate/hourly/daily/weekly frequency.
- `/api/notifications/stream` provides authenticated Server-Sent Events. It is the deployable real-time fallback; a WebSocket/PubSub adapter can publish the same event envelope without changing notification records or clients.
- Email delivery uses Resend through `EmailQueue` and `EMAIL` jobs. Delivery state, provider ID, retry timing, and terminal dead-letter state are persisted. Production requires `RESEND_API_KEY` and `RESEND_FROM_EMAIL`.

## Jobs, scheduling, exports, and webhooks

- `POST /api/jobs/worker` and `POST /api/jobs/scheduler` require `FLOW_WORKER_SECRET`. The supplied worker loop invokes the scheduler then drains a bounded job batch.
- `SchedulerRun` prevents duplicate task/window execution across worker replicas. Daily snapshots, analytics, reports, reminders, cleanup, and backup verification are enqueued by cadence, not executed during a user request.
- Async exports use `POST /api/reports/exports`. The worker generates CSV, XLSX, or PDF, applies per-export watermark text to PDF output, stores it in private S3, records `Report` and `ReportExport`, and notifies the requester. Scheduled reports queue the same export path and notify configured recipients to return to the authenticated workspace.
- Webhook endpoint secrets are returned once, hashed for lookup, encrypted at rest, and decrypted only inside the worker. Audited supported events write `WebhookDelivery` records and `WEBHOOK` jobs. Requests are timestamped, HMAC signed, retryable, and have terminal delivery states.
- Integration credentials are AES-256-GCM encrypted with `INTEGRATION_ENCRYPTION_KEY`; configuration rejects secret-shaped keys and API responses recursively redact them as a defense in depth. Saving credentials leaves an integration in `CONNECTING` until a configured provider adapter validates it; no unverified connection is reported as `CONNECTED`. Provider capability declarations prevent an integration from being asked to perform an unsupported action.

## Required production environment

`DATABASE_URL`, `DIRECT_URL`, `BETTER_AUTH_SECRET`, `CSRF_SECRET`, `STORAGE_SIGNING_SECRET`, `AUDIT_SIGNING_KEY`, `INTEGRATION_ENCRYPTION_KEY`, `FLOW_WORKER_SECRET`, all `S3_*` values, Resend values, and `NEXT_PUBLIC_APP_URL` are mandatory in production. Runtime secret resolution rejects missing CSRF, storage-signing, audit-signing, integration-encryption, and Better Auth values in production; development-only fallbacks cannot be used there. The application URL resolver also rejects a missing production URL so invitation and scheduled-report links cannot silently point to localhost. Provider-specific ClamAV/OCR values are mandatory before those stages may approve/process documents. The `/api/health/readiness` response reports only dependency readiness, never secret values.

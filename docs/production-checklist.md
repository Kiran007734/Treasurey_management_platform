# Production readiness checklist

- [ ] Better Auth production secret, email verification delivery, MFA policy, and HTTPS domain are configured.
- [ ] `CSRF_SECRET`, `STORAGE_SIGNING_SECRET`, `INTEGRATION_ENCRYPTION_KEY`, and `FLOW_WORKER_SECRET` are unique, high-entropy secrets in a secret manager.
- [ ] PostgreSQL uses TLS, least-privilege runtime/migration/backup roles, backups, and point-in-time recovery.
- [ ] S3 is private, encrypted, versioned, CORS-restricted, and has documented retention/quarantine rules.
- [ ] Resend sender domain is verified; worker, scheduler, webhook, email, and export queues are monitored.
- [ ] A distributed Redis-compatible rate-limit implementation and edge DDoS/WAF/CDN controls are enabled.
- [ ] CSP nonce, HSTS, COOP/COEP/CORP, CSRF, tenant isolation, audit integrity, and ledger integrity checks pass.
- [ ] ClamAV and OCR provider services are configured before document processing is enabled in production.
- [ ] Backup restore and incident-response exercises have recorded evidence within the required cadence.
- [ ] CI has passed schema validation, generated client, typecheck, lint, tests, and production build.

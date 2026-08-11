# Storage

FLOW stores evidence under organization-scoped object keys and never proxies file bytes through the Next server.

1. Register validated metadata through `POST /api/documents`.
2. Request a five-minute S3-compatible `PUT` URL from `POST /api/documents/:id/upload`.
3. Upload the original file directly to the object store.
4. Confirm it through `PATCH /api/documents/:id/upload`; only then are virus scan, OCR, and AI-analysis jobs queued.

`s3.service.ts` signs AWS Signature Version 4 requests without an SDK. Configure the S3 variables in `.env.example`, permit `PUT` with the `content-type` header from the application origin in bucket CORS, and keep direct bucket reads private so downloads use the signed route.

# FLOW deployment notes

Deploy the Next.js application with managed PostgreSQL, private S3-compatible storage, Better Auth, Resend, Redis, and a separately scaled worker. Use pooled `DATABASE_URL` for application traffic and `DIRECT_URL` for Prisma migrations. Configure every production variable through a private secret manager; run `prisma generate`, apply reviewed migrations in CI, and keep production seed data disabled.

`FLOW_DEPLOYMENT_PREFLIGHT=true npm run deployment:preflight` requires HTTPS application/database/provider URLs, a persistent `BETTER_AUTH_SECRET` (at least 32 characters), production security secrets, private storage, Redis, Resend, worker configuration, `FLOW_RATE_LIMIT_BACKEND=redis`, disabled development flags, and internal-only Compose database/Redis exposure. It reports variable names and statuses only.

For containers, never send `.env` into the Docker build context. Compose requires `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL`, `DIRECT_URL`, and `BETTER_AUTH_SECRET` explicitly; database URLs must address the internal `postgres` service and are never printed or committed. Set `FLOW_WORKER_SECRET` and run `docker compose up --build`. PostgreSQL and Redis are internal-only Compose services; terminate TLS at the managed load balancer or configure Nginx with managed certificates.

Before staging approval, verify `/api/health/readiness`, Better Auth registration, email verification, sign-in, sign-out, MFA, each role portal, tenant isolation, financial workflows, worker execution, and session revocation with approved non-production identities. Do not enable `FLOW_DEV_AUTH`, demo seeding, or destructive Prisma commands in a deployed environment.

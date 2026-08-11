# Deployment

Deploy the Next.js application with managed PostgreSQL, private S3-compatible storage, Clerk, Resend, and a separately scaled worker. Use pooled `DATABASE_URL` for application traffic and `DIRECT_URL` for Prisma migrations. Configure every production variable in `.env.example`, run `prisma generate`, apply reviewed migrations in CI, and keep production seed data disabled.

For containers, set `FLOW_WORKER_SECRET` and run `docker compose up --build`. The `web` service serves the App Router/API, `worker` invokes authenticated scheduler and worker endpoints, Redis is available for the distributed limiter/queue adapter, and Nginx exposes port 8080. Terminate TLS at the managed load balancer or configure Nginx with managed certificates; do not expose PostgreSQL, Redis, or the worker endpoint publicly.

For a database-backed local smoke test, set `NODE_ENV=development`, `FLOW_DEV_AUTH=true`, and the seeded identity variables from `.env.example`. This bypass is intentionally limited to development and is not an authentication substitute for deployed environments.

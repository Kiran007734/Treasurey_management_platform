# FLOW environment setup report

**Status:** Local PostgreSQL is connected and the migration ledger is current. Better Auth is the sole runtime identity provider. Redis, email delivery, approved role identities, and staging remain unverified.

| Check | Result |
|---|---|
| Node/npm and dependencies | PASS |
| PostgreSQL/database role | PASS — local development database is reachable |
| Prisma migrations | PASS — eleven migrations are applied/current |
| Better Auth runtime | PASS at source/configuration level |
| Redis/worker | NOT RUN — no confirmed local Redis service |
| Email/MFA delivery | NOT RUN — no configured mailbox/provider evidence |
| Seven authenticated roles | BLOCKED — identities and memberships were not provisioned |
| Staging | BLOCKED — no approved deployment target/credentials |

Configure a persistent `BETTER_AUTH_SECRET` before any shared deployment. Optional integrations should remain unset until they are intentionally tested. Do not paste credentials into chat or reports, and do not run destructive Prisma commands.

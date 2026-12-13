# Disaster recovery and backup guide

FLOW targets a one-hour recovery point objective (RPO) and two-hour recovery time objective (RTO). Database, storage, and configuration backups must be encrypted, versioned, stored separately, and restore-tested. A successful backup job alone is not evidence of recoverability.

## Safe non-production drill

The repository includes a read-only safety gate:

```powershell
$env:FLOW_BACKUP_NONPROD = "true"
npm run backup:preflight
```

The preflight loads `.env` without printing credentials, checks that `DATABASE_URL` and `DIRECT_URL` resolve to the same non-production host/database, rejects production-looking database names and `NODE_ENV=production`, and checks for `pg_dump`, `pg_restore`, and `psql`. It does not create, modify, or delete a database. Do not set `FLOW_BACKUP_NONPROD=true` for a production process.

The archive/list portion is automated as well:

```powershell
$env:FLOW_BACKUP_NONPROD = "true"
npm run backup:drill
```

`backup:drill` writes a custom-format archive only inside a temporary directory, validates it with `pg_restore --list`, reports a SHA-256 checksum, and removes the temporary archive. Without a recovery target it never modifies a database. For a fully local, disposable restore drill, set `FLOW_BACKUP_TEMP_CLUSTER=true` before running it; the command initializes a temporary PostgreSQL cluster on an ephemeral port, restores the archive, runs Prisma migration status plus read-only migration/table checks, stops the cluster, and removes its temporary files. No source database data is changed.

For a provider-like drill, provision an isolated non-production database and set its connection URL privately as `FLOW_BACKUP_RESTORE_URL` before running the same command. The optional `FLOW_BACKUP_CREATE_RECOVERY_DB=true` path requires a role with `CREATEDB`; the local application role intentionally does not have that privilege.

For a real drill, use a separately provisioned recovery database and a least-privilege backup role. Keep the backup and restore connection strings in the private secret manager or local process environment; never paste them into tickets, logs, shell history, or reports.

1. Declare the drill and record the source database identifier, backup timestamp, operator, and intended recovery database. Confirm the recovery database is isolated and disposable before proceeding.
2. Create an encrypted custom-format archive with the approved provider tooling. Use `DIRECT_URL` for the source connection and write the archive outside the repository. Do not use `--clean`, `dropdb`, `prisma migrate reset`, truncation, or ad-hoc deletes.
3. Validate the archive with `pg_restore --list` and record the archive checksum. A list-only validation is read-only.
4. Restore into the isolated recovery database with `pg_restore --no-owner --no-privileges`. Never point a restore command at production. Keep the recovery database private.
5. Run `npx prisma migrate status` against the recovery target, then run read-only integrity checks for schema version, audit-chain continuity, ledger balances, and document metadata/hash records. Do not reopen writes until these checks pass.
6. Start the web and worker services against the recovery target, confirm `/api/health/readiness`, and exercise only approved non-production smoke journeys. Measure RPO/RTO and record failures.
7. Remove the isolated recovery database using the provider's approved non-production cleanup procedure only after evidence is collected. Do not remove the source database or any production data.

## Recovery order

1. Declare the incident and freeze destructive changes.
2. Restore PostgreSQL using the managed provider's point-in-time recovery or a verified encrypted archive. Validate schema/migration version and audit/ledger integrity before reopening writes.
3. Restore private object-storage versions/snapshots, then validate document hashes and quarantine state.
4. Restore integration/configuration secrets from the approved secret manager and rotate credentials involved in the incident.
5. Bring web and worker services up, confirm `/api/health/readiness`, drain only safe queue work, and communicate status to affected organizations.

Run this procedure at least quarterly in a non-production recovery environment. Record the backup identifier, checksum, restore target, verification output, RPO/RTO, and incident owner as evidence. Mark the production checklist item complete only after a real provider-backed drill has passed.

## Current local status

PostgreSQL 18.7 client tooling is installed locally. `npm run backup:preflight` passes, and `FLOW_BACKUP_NONPROD=true FLOW_BACKUP_TEMP_CLUSTER=true npm run backup:drill` passed archive creation, restore, and read-only integrity checks (11 migrations and 68 public tables) without changing the source database. Managed staging/production backup scheduling, provider restore, and RPO/RTO evidence remain unverified.

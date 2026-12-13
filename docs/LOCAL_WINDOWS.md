# Running FLOW on this Windows machine

Use PowerShell in the repository directory that contains package.json. The local launcher uses the existing PostgreSQL database configured in .env. PostgreSQL migration status can be checked with `npx --no-install prisma migrate status`.

```powershell
.\scripts\start-local.ps1
```

The launcher starts the local inbox, object store, web server and, when Redis 7 responds, the worker and its scheduler. It returns success after the readiness endpoint passes. Open http://localhost:3000 and check http://localhost:3000/api/health/readiness. The inbox is available at http://localhost:8025. Mail is captured on this machine. Access to that inbox allows use of local test verification and password-reset links.

On this machine FLOW uses Microsoft Garnet 2.2.15 and a private .NET 10 runtime under the current user's LocalAppData. The launcher starts the Microsoft-signed server on 127.0.0.1:6379. Redis clients use real server-side transactions and expiry for request limits and heartbeat freshness. PostgreSQL holds durable financial records, job claims and retry state. Local object storage uses S3Proxy.

## Registration and sign-in

Open [Create account](http://localhost:3000/sign-up) and register with your name, email and password. Open the [local development inbox](http://localhost:8025). The first email is addressed to the student. After the first code is accepted, the second message goes to the configured registration approver. Enter each six-digit code in the same browser that started registration. Each expires after five minutes. Wait one minute to resend. Five incorrect attempts exhaust that stage.

The Windows launcher captures both messages locally. Anyone with access to this development inbox can read both codes. With a real mail provider, only the designated approver receives the second message and decides whether to share its code with that applicant.

[Sign in](http://localhost:3000/sign-in) with an existing email and password. Verified ordinary accounts go directly to their assigned dashboard. Accounts enrolled in MFA retain their factor challenge. Platform Admin, Treasurer, President and Faculty Coordinator retain their privileged MFA policy. Multiple eligible workspaces require a selection. Password resets use the existing single-use email link.

### Database and configuration

Before applying the registration migration, back up authentication configuration and check Prisma migration status. Review migration `20261212010000_pending_registrations`, which creates only the pending challenge table and its expiry index. Apply with `npm run db:migrate:deploy` and run `npx --no-install prisma migrate status`. Existing password hashes, users, memberships, grants and ledgers require no conversion.

Set `FLOW_REGISTRATION_APPROVAL_EMAIL` privately and set `FLOW_REGISTRATION_ORG_ID` to the UUID of the dedicated active registration workspace. Both are server-side configuration. New public registrations receive only Member in that workspace. This installation uses a dedicated FLOW Student Registration workspace. For external delivery, configure the Resend API key and verified sender and test receipt in both independent inboxes.

## Seven test logins

Run the following from the same Windows account that created the fixtures. The first command verifies or creates the seven assignments in the local development database. The second opens Chromium and fills the chosen account's credentials. Submit the form, use the local inbox to verify the email and complete MFA when prompted. Keep the launch terminal open while using the browser.

```powershell
.\scripts\local-identities.ps1
.\scripts\local-identities.ps1 -Role treasurer
```

Role arguments are `platform-admin`, `club-admin`, `treasurer`, `president`, `secretary`, `faculty-coordinator` and `member`. Passwords are saved in a Windows current-user encrypted credential file. These accounts belong to a dedicated local test organization or hold a local platform grant.

Run `.\scripts\local-identities.ps1 -Verify` to exercise all seven generated accounts in Chromium against localhost:3000. For the four privileged Windows fixtures, password sign-in sends a six-digit code to the local inbox. Open the newest ?Your FLOW test sign-in code? addressed to the fixture and enter it within five minutes. The launcher reads the fixture list at web startup. Restart the FLOW web process after first provisioning fixtures. Personal accounts keep their enrolled authenticator.

## Verification

```powershell
npm test
npm run lint
npm run typecheck
npm run db:validate
node scripts/local-runtime.mjs storage
$env:PG_BIN_DIR = (Get-ChildItem "$env:ProgramFiles/PostgreSQL/*/bin/initdb.exe" | Select-Object -First 1).DirectoryName
$env:FLOW_CHECK_REDIS = "true"
$env:FLOW_CHECK_PORTAL_BROWSERS = "true"
npm run test:isolated
```

The isolated suite starts its own PostgreSQL and Redis processes. Set REDIS_SERVER_BIN to the approved executable's absolute path if it is outside PATH. Local runtime data, logs and the stored S3 readback marker live under `%LOCALAPPDATA%\FlowTreasuryLocal`. The object-store check reads its earlier marker before rewriting it, so it also checks persistence when repeated after a service restart.

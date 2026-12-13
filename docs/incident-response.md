# Incident response guide

1. Classify the event as low, medium, high, or critical. Critical examples include a tenant-boundary violation, audit-chain failure, privilege escalation, repeated MFA attack, or suspected platform-admin compromise.
2. Contain first: revoke affected Better Auth sessions, disable affected integration/webhook endpoints, rotate exposed secrets, preserve audit/export/document evidence, and block suspicious network sources at the edge.
3. Create or update a tenant-scoped `SecurityIncident` with timeline, affected organizations, evidence, owner, and containment action. Do not alter financial or audit history while investigating.
4. Verify audit and ledger integrity, inspect access/export/document logs, identify affected records, and perform corrections only through authorized reversals or governed workflows.
5. Recover from known-good credentials/backups, notify affected organizations through approved incident communication, record RTO/RPO outcomes, and complete a postmortem with prevention actions.

Use the platform incident API only for authorized security staff. External breach-notification obligations vary by jurisdiction and must be handled by the organization’s legal/compliance owner.

# Tenant isolation

`organizationId` is present on every organization-owned financial, audit, reporting, notification, and file-metadata model. The server boundary uses `requireTenantContext`, `scopedWhere`, and `ScopedRepository` so tenant filtering is repeated at the repository layer.

Never accept an organization ID from the browser as authority. Resolve the active organization from the authenticated membership/session, compare it to resource ownership, and reject mismatches before returning data or generating an export.

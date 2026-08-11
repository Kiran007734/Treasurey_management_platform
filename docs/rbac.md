# RBAC

Memberships carry a system role and may point to an organization-specific `Role`. `Permission` and `RolePermission` allow fine-grained policy expansion. Every service must call `requirePermission` after the tenant context has been established.

Platform-admin roles are the only context allowed to operate across tenants, and those operations must still be explicit and audited.

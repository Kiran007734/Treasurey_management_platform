# FLOW route map

The App Router is organized into route groups so public, onboarding, dashboard, and platform-admin concerns remain isolated:

- `(auth)`: sign-in, sign-up, password recovery, email verification
- `(onboarding)`: club registration, verification, review, approval
- `(dashboard)`: organization-scoped treasury workspace and operating modules
- `admin`: platform-wide verification and security operations
- `landing`: pricing, features, security, documentation, and support

Every dashboard API and service must receive a `TenantContext` before it can query an organization-owned resource.

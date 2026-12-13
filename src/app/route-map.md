# FLOW route map

See the [role navigation and permission matrix](../../docs/FRONTEND_ROUTES.md) and the [frontend acceptance results](../../docs/FRONTEND_ACCEPTANCE.md).

- The public root offers six officer portals and separate Member access. The dynamic login page resolves the seven supported role slugs.
- The /auth routes handle the existing challenge, session continuation and workspace selection. The /onboarding tree is session-protected.
- /dashboard serves club roles in the active membership. /dashboard/dashboard redirects to it.
- /admin/analytics is the platform entry. Platform grants do not confer club access.
- The server resolves a membership from the session before using the selected workspace. Page checks and API authorization are separate.

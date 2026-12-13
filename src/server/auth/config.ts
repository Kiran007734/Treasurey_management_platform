/** Production requires an explicit Better Auth secret; local development may use a process-only fallback. */
export function isAuthConfigured(environment: { BETTER_AUTH_SECRET?: string } = {
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
}, runtime = process.env.NODE_ENV) {
  return runtime !== "production" || Boolean(environment.BETTER_AUTH_SECRET?.trim());
}

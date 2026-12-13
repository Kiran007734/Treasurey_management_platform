/**
 * Derive the age of the Better Auth session created by the two-factor sign-in
 * flow. Enrollment alone is not proof of a recent step-up verification.
 */
export function factorVerificationAge(
  input: { twoFactorEnabled: boolean; createdAt: Date | string },
  now = Date.now(),
): [number, number] | null {
  if (!input.twoFactorEnabled) return null;
  const createdAt = new Date(input.createdAt).getTime();
  if (!Number.isFinite(createdAt)) return null;
  return [0, Math.max(0, Math.floor((now - createdAt) / 60_000))];
}


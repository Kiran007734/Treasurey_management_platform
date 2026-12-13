import { AppError } from "@/server/errors/AppError";

export type InvitationAcceptanceCandidate = {
  status: string;
  expiresAt: Date;
  email: string;
  organizationStatus: string;
  organizationDeletedAt?: Date | null;
};

export function normalizeInvitationEmail(email: string) {
  return email.trim().toLowerCase();
}

/**
 * Validate the security-sensitive parts of invitation acceptance without
 * touching persistence. Keeping this logic pure makes the route easy to test
 * and keeps expired, revoked, and cross-account tokens indistinguishable.
 */
export function validateInvitationForAcceptance(
  invitation: InvitationAcceptanceCandidate,
  signedInEmail: string,
  now = new Date(),
) {
  if (invitation.status !== "PENDING" || invitation.expiresAt <= now) {
    throw new AppError("NOT_FOUND", "This invitation is invalid or expired.");
  }
  if (!["APPROVED", "ACTIVE"].includes(invitation.organizationStatus) || invitation.organizationDeletedAt) {
    throw new AppError("BUSINESS_RULE", "This organization is not currently accepting members.");
  }
  if (normalizeInvitationEmail(invitation.email) !== normalizeInvitationEmail(signedInEmail)) {
    throw new AppError("FORBIDDEN", "This invitation belongs to a different verified email address.");
  }
}

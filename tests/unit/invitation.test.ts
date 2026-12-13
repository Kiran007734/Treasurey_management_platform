import assert from "node:assert/strict";
import test from "node:test";
import { AppError } from "@/server/errors/AppError";
import { validateInvitationForAcceptance } from "@/server/governance/invitation.service";

const baseInvitation = {
  status: "PENDING",
  expiresAt: new Date("2026-12-10T00:00:00.000Z"),
  email: "Invitee@Example.com",
  organizationStatus: "ACTIVE",
  organizationDeletedAt: null,
};
const now = new Date("2026-12-01T00:00:00.000Z");

test("a pending invitation accepts the matching verified email", () => {
  assert.doesNotThrow(() => validateInvitationForAcceptance(baseInvitation, " invitee@example.com ", now));
});

test("an invitation cannot be accepted by a different email", () => {
  assert.throws(() => validateInvitationForAcceptance(baseInvitation, "other@example.com", now), (error: unknown) => error instanceof AppError && error.code === "FORBIDDEN");
});

test("expired and already-used invitations are not disclosed", () => {
  assert.throws(() => validateInvitationForAcceptance({ ...baseInvitation, expiresAt: now }, baseInvitation.email, now), (error: unknown) => error instanceof AppError && error.code === "NOT_FOUND");
  assert.throws(() => validateInvitationForAcceptance({ ...baseInvitation, status: "ACCEPTED" }, baseInvitation.email, now), (error: unknown) => error instanceof AppError && error.code === "NOT_FOUND");
});

test("invitations cannot activate membership in an unavailable organization", () => {
  assert.throws(() => validateInvitationForAcceptance({ ...baseInvitation, organizationStatus: "SUSPENDED" }, baseInvitation.email, now), (error: unknown) => error instanceof AppError && error.code === "BUSINESS_RULE");
  assert.throws(() => validateInvitationForAcceptance({ ...baseInvitation, organizationDeletedAt: now }, baseInvitation.email, now), (error: unknown) => error instanceof AppError && error.code === "BUSINESS_RULE");
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  organizationSlugBase,
  validateOrganizationRegistration,
} from "@/server/onboarding/organization-registration";

test("organization registration validates the required organization profile", () => {
  const registration = validateOrganizationRegistration({
    name: "Enactus Delhi",
    institution: "Delhi Technological University",
    city: "New Delhi",
    expectedAnnualActivity: "medium",
    startingFocus: "ledger",
  });
  assert.equal(registration.city, "New Delhi");
  assert.throws(
    () => validateOrganizationRegistration({ ...registration, expectedAnnualActivity: "unknown" }),
    /invalid/,
  );
});

test("organization slugs are stable and URL-safe", () => {
  assert.equal(organizationSlugBase("Enactus Delhi!"), "enactus-delhi");
  assert.equal(organizationSlugBase("  "), "organization");
});

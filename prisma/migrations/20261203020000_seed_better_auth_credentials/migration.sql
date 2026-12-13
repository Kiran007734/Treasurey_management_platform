-- Preserve existing FLOW users without guessing passwords or linking by email.
-- These credential rows intentionally have NULL password values; each user must
-- complete a verified password-reset/proofing flow before password sign-in.
INSERT INTO "auth_accounts" ("id", "accountId", "providerId", "userId", "createdAt", "updatedAt")
SELECT gen_random_uuid(), u."id"::text, 'credential', u."id", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "users" AS u
WHERE NOT EXISTS (
  SELECT 1 FROM "auth_accounts" AS a
  WHERE a."providerId" = 'credential' AND a."accountId" = u."id"::text
);

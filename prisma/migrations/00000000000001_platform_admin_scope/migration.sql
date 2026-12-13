CREATE TABLE "platform_admin_grants" (
    "userId" UUID NOT NULL,
    "grantedById" UUID,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_admin_grants_pkey" PRIMARY KEY ("userId")
);

CREATE INDEX "platform_admin_grants_revokedAt_grantedAt_idx"
    ON "platform_admin_grants"("revokedAt", "grantedAt");

ALTER TABLE "platform_admin_grants"
    ADD CONSTRAINT "platform_admin_grants_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "platform_admin_grants"
    ADD CONSTRAINT "platform_admin_grants_grantedById_fkey"
    FOREIGN KEY ("grantedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

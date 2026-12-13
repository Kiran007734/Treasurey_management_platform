-- Additive Clerk organization mapping. Existing organizations remain unmapped.
ALTER TABLE "organizations" ADD COLUMN "clerkId" TEXT;
CREATE UNIQUE INDEX "organizations_clerkId_key" ON "organizations"("clerkId");

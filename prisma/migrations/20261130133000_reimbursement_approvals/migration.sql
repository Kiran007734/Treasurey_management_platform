-- Persist reimbursement decisions separately from transaction approvals.
CREATE TABLE "reimbursement_approvals" (
    "id" UUID NOT NULL,
    "reimbursementId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "approverId" UUID NOT NULL,
    "approvalLevel" INTEGER NOT NULL,
    "action" "ApprovalAction" NOT NULL,
    "comment" TEXT,
    "actedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reimbursement_approvals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "reimbursement_approvals_reimbursementId_approvalLevel_key"
ON "reimbursement_approvals"("reimbursementId", "approvalLevel");
CREATE INDEX "reimbursement_approvals_organizationId_reimbursementId_idx"
ON "reimbursement_approvals"("organizationId", "reimbursementId");
CREATE INDEX "reimbursement_approvals_organizationId_approverId_idx"
ON "reimbursement_approvals"("organizationId", "approverId");

ALTER TABLE "reimbursement_approvals" ADD CONSTRAINT "reimbursement_approvals_reimbursementId_fkey"
FOREIGN KEY ("reimbursementId") REFERENCES "reimbursements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reimbursement_approvals" ADD CONSTRAINT "reimbursement_approvals_organizationId_fkey"
FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reimbursement_approvals" ADD CONSTRAINT "reimbursement_approvals_approverId_fkey"
FOREIGN KEY ("approverId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

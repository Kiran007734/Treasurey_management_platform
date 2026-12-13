BEGIN;
CREATE TABLE club_dues (
 id uuid PRIMARY KEY, "organizationId" uuid NOT NULL REFERENCES organizations(id),
 "memberId" uuid NOT NULL REFERENCES memberships(id), "eventId" uuid REFERENCES events(id),
 "createdBy" uuid NOT NULL REFERENCES users(id), title text NOT NULL,
 expected decimal(14,2) NOT NULL CHECK(expected>0 AND expected<>'NaN'),
 "dueDate" date NOT NULL, "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE ("organizationId",id)
);
CREATE INDEX "club_dues_organizationId_memberId_idx" ON club_dues("organizationId","memberId");
ALTER TABLE transactions ADD COLUMN "dueId" uuid,
 ADD FOREIGN KEY ("organizationId","dueId") REFERENCES club_dues("organizationId",id),
 ADD CHECK ("dueId" IS NULL OR type='MEMBERSHIP_COLLECTION');
CREATE INDEX "transactions_dueId_idx" ON transactions("dueId");
CREATE UNIQUE INDEX club_receipt_reference ON transactions("organizationId",upper(trim("referenceNumber"))) WHERE "dueId" IS NOT NULL;
ALTER TABLE budget_categories ADD COLUMN active boolean NOT NULL DEFAULT true;
CREATE TABLE club_evidence (
 id uuid PRIMARY KEY, "organizationId" uuid NOT NULL REFERENCES organizations(id),
 "uploadedBy" uuid NOT NULL REFERENCES users(id), "fileName" text NOT NULL, mime text NOT NULL,
 size integer NOT NULL CHECK(size BETWEEN 1 AND 10000000), checksum text NOT NULL,
 "transactionId" uuid REFERENCES transactions(id), "reimbursementId" uuid REFERENCES reimbursements(id),
 "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK (num_nonnulls("transactionId","reimbursementId")<=1)
);
CREATE INDEX "club_evidence_organizationId_transactionId_idx" ON club_evidence("organizationId","transactionId");
CREATE INDEX "club_evidence_organizationId_reimbursementId_idx" ON club_evidence("organizationId","reimbursementId");
-- Preserve category names used as historical transaction references.
CREATE FUNCTION flow_used_category_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.category=OLD.category THEN RETURN NEW; END IF;
 IF OLD."spentAmount"<>0 OR EXISTS (SELECT FROM transactions WHERE "linkedBudgetId"=OLD."budgetId" AND category=OLD.category)
 THEN RAISE EXCEPTION 'Used category must be retained'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER preserve_used_category BEFORE DELETE OR UPDATE OF category ON budget_categories
 FOR EACH ROW EXECUTE FUNCTION flow_used_category_guard();
COMMIT;
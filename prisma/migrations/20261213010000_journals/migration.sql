BEGIN;
-- CreateEnum
CREATE TYPE "AccountClass" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "JournalKind" AS ENUM ('TRANSACTION', 'LIABILITY', 'SETTLEMENT', 'OPENING', 'REVERSAL', 'CORRECTION');

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "claimId" UUID,
ADD COLUMN     "correctsId" UUID,
ADD COLUMN     "destinationId" UUID;

-- CreateTable
CREATE TABLE "chart_accounts" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "classification" "AccountClass" NOT NULL,
    "normal" "LedgerEntryType" NOT NULL,
    "parentId" UUID,
    "treasuryId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chart_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_mappings" (
    "organizationId" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "accountId" UUID NOT NULL,

    CONSTRAINT "account_mappings_pkey" PRIMARY KEY ("organizationId","purpose")
);

-- CreateTable
CREATE TABLE "journals" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "kind" "JournalKind" NOT NULL,
    "transactionId" UUID,
    "reimbursementId" UUID,
    "openingAccountId" UUID,
    "eventId" UUID,
    "reversalOf" UUID,
    "correctionOf" UUID,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "createdBy" UUID NOT NULL,
    "approvedBy" UUID NOT NULL,
    "postingDate" TIMESTAMP(3) NOT NULL,
    "postedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB NOT NULL,
    "digest" TEXT NOT NULL,

    CONSTRAINT "journals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_lines" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "journalId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "accountId" UUID NOT NULL,
    "debit" DECIMAL(18,2) NOT NULL,
    "credit" DECIMAL(18,2) NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chart_accounts_treasuryId_key" ON "chart_accounts"("treasuryId");

-- CreateIndex
CREATE UNIQUE INDEX "chart_accounts_organizationId_id_key" ON "chart_accounts"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "chart_accounts_organizationId_code_key" ON "chart_accounts"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "journals_transactionId_key" ON "journals"("transactionId");

-- CreateIndex
CREATE UNIQUE INDEX "journals_openingAccountId_key" ON "journals"("openingAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "journals_reversalOf_key" ON "journals"("reversalOf");

-- CreateIndex
CREATE UNIQUE INDEX "journals_correctionOf_key" ON "journals"("correctionOf");

-- CreateIndex
CREATE INDEX "journals_organizationId_postingDate_idx" ON "journals"("organizationId", "postingDate");

-- CreateIndex
CREATE UNIQUE INDEX "journals_organizationId_id_key" ON "journals"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "journals_organizationId_sequence_key" ON "journals"("organizationId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "journals_organizationId_sourceKey_key" ON "journals"("organizationId", "sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "journals_organizationId_reference_key" ON "journals"("organizationId", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "journals_organizationId_reimbursementId_kind_key" ON "journals"("organizationId", "reimbursementId", "kind");

-- CreateIndex
CREATE INDEX "journal_lines_organizationId_accountId_idx" ON "journal_lines"("organizationId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "journal_lines_journalId_position_key" ON "journal_lines"("journalId", "position");

-- AddForeignKey
ALTER TABLE "chart_accounts" ADD CONSTRAINT "chart_accounts_organizationId_parentId_fkey" FOREIGN KEY ("organizationId", "parentId") REFERENCES "chart_accounts"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "account_mappings" ADD CONSTRAINT "account_mappings_organizationId_accountId_fkey" FOREIGN KEY ("organizationId", "accountId") REFERENCES "chart_accounts"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_organizationId_journalId_fkey" FOREIGN KEY ("organizationId", "journalId") REFERENCES "journals"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_organizationId_accountId_fkey" FOREIGN KEY ("organizationId", "accountId") REFERENCES "chart_accounts"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE chart_accounts
 ADD FOREIGN KEY ("organizationId") REFERENCES organizations(id),
 ADD FOREIGN KEY ("treasuryId") REFERENCES treasury_accounts(id),
 ADD CHECK ((classification IN ('ASSET','EXPENSE')) = (normal='DEBIT')),
 ADD CHECK ("parentId" IS DISTINCT FROM id AND ("treasuryId" IS NULL OR classification='ASSET'));
ALTER TABLE transactions
 ADD FOREIGN KEY ("claimId") REFERENCES reimbursements(id),
 ADD FOREIGN KEY ("destinationId") REFERENCES treasury_accounts(id),
 ADD FOREIGN KEY ("correctsId") REFERENCES transactions(id);
ALTER TABLE journals
 ADD FOREIGN KEY ("organizationId") REFERENCES organizations(id),
 ADD FOREIGN KEY ("createdBy") REFERENCES users(id),
 ADD FOREIGN KEY ("approvedBy") REFERENCES users(id),
 ADD FOREIGN KEY ("transactionId") REFERENCES transactions(id),
 ADD FOREIGN KEY ("reimbursementId") REFERENCES reimbursements(id),
 ADD FOREIGN KEY ("openingAccountId") REFERENCES treasury_accounts(id),
 ADD FOREIGN KEY ("eventId") REFERENCES events(id),
 ADD FOREIGN KEY ("organizationId","reversalOf") REFERENCES journals("organizationId",id),
 ADD FOREIGN KEY ("organizationId","correctionOf") REFERENCES journals("organizationId",id),
 ADD CHECK (sequence>0 AND status IN ('BUILDING','POSTED') AND length(digest)=64),
 ADD CHECK ((kind='REVERSAL')=("reversalOf" IS NOT NULL)
 AND (kind='CORRECTION')=("correctionOf" IS NOT NULL)
 AND (kind='OPENING')=("openingAccountId" IS NOT NULL)
 AND (kind IN ('LIABILITY','SETTLEMENT'))=("reimbursementId" IS NOT NULL)
 AND (kind IN ('TRANSACTION','CORRECTION','REVERSAL'))=("transactionId" IS NOT NULL));
ALTER TABLE journal_lines ADD CHECK (position>0 AND
 ((debit>0 AND credit=0) OR (credit>0 AND debit=0)) AND debit<>'NaN' AND credit<>'NaN');

CREATE FUNCTION flow_chart_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND
   (to_jsonb(OLD)-'active'-'updatedAt')<>(to_jsonb(NEW)-'active'-'updatedAt')) THEN
   RAISE EXCEPTION 'Account identity is permanent';
 END IF;
 IF NEW."treasuryId" IS NOT NULL AND NOT EXISTS(SELECT FROM treasury_accounts
   WHERE id=NEW."treasuryId" AND "organizationId"=NEW."organizationId") THEN RAISE EXCEPTION 'Invalid treasury'; END IF;
 IF NEW."parentId" IS NOT NULL AND NOT EXISTS(SELECT FROM chart_accounts
   WHERE id=NEW."parentId" AND classification=NEW.classification AND "organizationId"=NEW."organizationId")
 THEN RAISE EXCEPTION 'Invalid hierarchy'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER chart_guard BEFORE INSERT OR UPDATE OR DELETE ON chart_accounts FOR EACH ROW EXECUTE FUNCTION flow_chart_guard();

CREATE FUNCTION flow_line_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Immutable journal line'; END IF;
 PERFORM 1 FROM journals WHERE id=NEW."journalId" AND status='BUILDING' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Journal is sealed'; END IF;
 PERFORM 1 FROM chart_accounts WHERE id=NEW."accountId" AND active AND "organizationId"=NEW."organizationId" FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid or inactive account'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER line_guard BEFORE INSERT OR UPDATE OR DELETE ON journal_lines FOR EACH ROW EXECUTE FUNCTION flow_line_guard();

CREATE FUNCTION flow_journal_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP='INSERT' AND NEW.status='BUILDING' THEN RETURN NEW; END IF;
 IF TG_OP<>'UPDATE' OR OLD.status<>'BUILDING' OR NEW.status<>'POSTED' OR
   (to_jsonb(OLD)-'status')<>(to_jsonb(NEW)-'status') THEN RAISE EXCEPTION 'Immutable journal'; END IF;
 IF NOT EXISTS(SELECT FROM journal_lines WHERE "journalId"=NEW.id
   HAVING count(*)>=2 AND count(DISTINCT "accountId")>=2 AND sum(debit)=sum(credit))
 THEN RAISE EXCEPTION 'Unbalanced journal'; END IF;
 IF NEW."reversalOf" IS NOT NULL AND EXISTS(
   SELECT 1 FROM journal_lines WHERE "journalId" IN (NEW.id,NEW."reversalOf")
   GROUP BY "accountId" HAVING sum(debit)<>sum(credit))
 THEN RAISE EXCEPTION 'Incorrect reversal'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER journal_guard BEFORE INSERT OR UPDATE OR DELETE ON journals FOR EACH ROW EXECUTE FUNCTION flow_journal_guard();

CREATE FUNCTION flow_journal_commit() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF NOT EXISTS(SELECT FROM journals WHERE id=NEW.id AND status='POSTED')
 OR (NEW."transactionId" IS NOT NULL AND NOT EXISTS(SELECT FROM transactions t WHERE t.id=NEW."transactionId"
 AND t."organizationId"=NEW."organizationId" AND t.status IN ('APPROVED','PAID','RECONCILED','REVERSED')
 AND t.amount=(SELECT sum(debit) FROM journal_lines WHERE "journalId"=NEW.id)))
 OR (NEW."reimbursementId" IS NOT NULL AND NOT EXISTS(SELECT FROM reimbursements WHERE id=NEW."reimbursementId"
 AND "organizationId"=NEW."organizationId" AND status IN ('APPROVED','PAID')))
 OR (NEW."openingAccountId" IS NOT NULL AND NOT EXISTS(SELECT FROM treasury_accounts WHERE id=NEW."openingAccountId" AND "organizationId"=NEW."organizationId"))
 OR (NEW."eventId" IS NOT NULL AND NOT EXISTS(SELECT FROM events WHERE id=NEW."eventId" AND "organizationId"=NEW."organizationId"))
 THEN RAISE EXCEPTION 'Unsealed journal or invalid source'; END IF;
 RETURN NULL;
END $fn$;
CREATE CONSTRAINT TRIGGER journal_commit AFTER INSERT ON journals DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION flow_journal_commit();

-- Only new posted sources must have a journal. Never manufacture historical postings.
CREATE FUNCTION flow_posted_source() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF NEW.status IN ('APPROVED','PAID','RECONCILED') AND NOT EXISTS(
   SELECT FROM journals WHERE "transactionId"=NEW.id AND "organizationId"=NEW."organizationId" AND status='POSTED')
 THEN RAISE EXCEPTION 'Missing journal'; END IF;
 RETURN NULL;
END $fn$;
CREATE CONSTRAINT TRIGGER posted_source AFTER INSERT OR UPDATE OF status ON transactions
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION flow_posted_source();


-- Preserve source identities without inferring offsets or opening amounts.
INSERT INTO chart_accounts (id,"organizationId",code,name,classification,normal,"treasuryId",active,"createdAt","updatedAt")
 SELECT id,"organizationId",'BANK-'||id,name,'ASSET','DEBIT',id,("isActive" AND currency='INR'),"createdAt","updatedAt"
 FROM treasury_accounts;
CREATE FUNCTION flow_claim_commit() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF NEW.status IN ('APPROVED','PAID') AND NOT EXISTS(
 SELECT FROM journals WHERE "organizationId"=NEW."organizationId" AND "reimbursementId"=NEW.id AND kind='LIABILITY')
 THEN RAISE EXCEPTION 'Missing reimbursement liability'; END IF;
 RETURN NULL;
END $fn$;
CREATE CONSTRAINT TRIGGER claim_commit AFTER INSERT OR UPDATE OF status ON reimbursements DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION flow_claim_commit();
COMMIT;

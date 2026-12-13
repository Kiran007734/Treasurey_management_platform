BEGIN;
ALTER TYPE "JournalKind" ADD VALUE 'RETURN';
ALTER TABLE journals
 ADD COLUMN "returnOf" uuid,
 ADD COLUMN "returnMode" text,
 ADD COLUMN "returnAmount" decimal(18,2),
 ADD CONSTRAINT return_parent FOREIGN KEY ("organizationId","returnOf") REFERENCES journals("organizationId",id),
 ADD CONSTRAINT return_shape CHECK (
 (kind::text='RETURN' AND "returnOf" IS NOT NULL AND "returnMode" IS NOT NULL
 AND "returnMode" IN ('PARTIAL','REFUND','REPAYMENT','CLEARING','OPENING','ADVANCE_RETURN')
 AND "returnAmount" IS NOT NULL AND "returnAmount">0 AND "returnAmount"<>'NaN')
 OR (kind::text<>'RETURN' AND "returnOf" IS NULL AND "returnMode" IS NULL AND "returnAmount" IS NULL));
CREATE INDEX "journals_organizationId_returnOf_idx" ON journals("organizationId","returnOf");

-- Serialize even writers using repeatable read. This is an enforcement counter only.
CREATE TABLE journal_return_limits (
  "originalId" uuid PRIMARY KEY REFERENCES journals(id),
  used decimal(18,2) NOT NULL CHECK (used>0 AND used<>'NaN')
);

CREATE FUNCTION flow_return_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  parent journals%ROWTYPE;
  total numeric;
  taken numeric;
  entry_amount numeric;
BEGIN
  IF NEW.status<>'POSTED' OR (NEW."returnOf" IS NULL AND NEW."reversalOf" IS NULL) THEN RETURN NEW; END IF;
  SELECT * INTO STRICT parent FROM journals WHERE id=coalesce(NEW."returnOf",NEW."reversalOf")
    AND "organizationId"=NEW."organizationId" AND status='POSTED' FOR UPDATE;
  IF parent.kind::text IN ('RETURN','REVERSAL','LIABILITY') OR
    EXISTS(SELECT FROM journals WHERE "reversalOf"=parent.id AND id<>NEW.id)
    THEN RAISE EXCEPTION 'Invalid or already reversed source'; END IF;
  SELECT sum(debit) INTO total FROM journal_lines WHERE "journalId"=parent.id;
  entry_amount:=coalesce(NEW."returnAmount",total);
  IF NEW."returnOf" IS NOT NULL THEN
    IF (parent.kind='OPENING')<>(NEW."returnMode"='OPENING') OR
       (parent.kind='SETTLEMENT')<>(NEW."returnMode"='CLEARING') OR
       (NEW."returnMode" IN ('REPAYMENT','CLEARING','OPENING') AND entry_amount<>total)
       OR NEW."postingDate"<parent."postingDate"
       OR (SELECT count(*) FROM journal_lines WHERE "journalId"=parent.id)<>2
       OR (SELECT count(*) FROM journal_lines WHERE "journalId"=NEW.id)<>2
       OR EXISTS(SELECT FROM journal_lines l WHERE l."journalId"=NEW.id AND NOT EXISTS(
         SELECT FROM journal_lines p WHERE p."journalId"=parent.id AND p."accountId"=l."accountId"
         AND ((p.debit>0 AND l.credit=entry_amount) OR (p.credit>0 AND l.debit=entry_amount))))
       THEN RAISE EXCEPTION 'Invalid return lines'; END IF;
  END IF;
  INSERT INTO journal_return_limits AS cap ("originalId",used) VALUES(parent.id,entry_amount)
    ON CONFLICT ("originalId") DO UPDATE SET used=cap.used+EXCLUDED.used RETURNING used INTO taken;
  IF taken>total THEN RAISE EXCEPTION 'Return exceeds original amount'; END IF;
  RETURN NEW;
END $fn$;
CREATE TRIGGER return_guard BEFORE UPDATE ON journals FOR EACH ROW EXECUTE FUNCTION flow_return_guard();
COMMIT;

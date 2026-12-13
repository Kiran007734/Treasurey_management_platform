import { createRequire } from "node:module";
import { PrismaClient } from "@prisma/client";
const require = createRequire(import.meta.url);
require("tsx/cjs");
const { snapshot, inspect } = require("../src/server/accounting/reports.ts");
const target = new URL(process.env.DATABASE_URL);
if (
  !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
  target.pathname !== "/flow_treasury_dev" ||
  process.env.NODE_ENV === "production"
)
  throw new Error("Local development database required.");
const db = new PrismaClient({ datasourceUrl: target.href });
try {
  const only = process.argv[2];
  if (only && !/^[a-f0-9-]{36}$/i.test(only)) throw Error();
  const result = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const orgs = await tx.organization.findMany({
        where: only ? { id: only } : {},
        select: { id: true },
      });
      if (only && orgs.length === 0) throw Error();
      const totals = {
        organizations: orgs.length,
        posted: 0,
        balanced: 0,
        unbalanced: 0,
        unmapped: 0,
        errors: 0,
        findings: {},
      };
      for (const { id } of orgs) {
        const audit = inspect(await snapshot(tx, id));
        totals.posted += audit.posted;
        totals.balanced += audit.balanced;
        totals.unbalanced += audit.unbalanced;
        totals.errors += audit.errors.length;
        if (audit.history === "Review required") totals.unmapped++;
        for (const e of audit.errors) totals.findings[e.code] = (totals.findings[e.code] ?? 0) + 1;
      }
      const [audit] = await tx.$queryRaw`
      WITH history AS (
        SELECT *, row_number() OVER w AS pos, lag("integrityHash") OVER w AS prior
        FROM audit_logs WHERE (${only ?? null}::uuid IS NULL OR "organizationId"=${only ?? null}::uuid)
        WINDOW w AS (PARTITION BY "organizationId" ORDER BY "integritySequence")
      )
      SELECT count(*)::int AS rows, count(*) FILTER (WHERE pos<>"integritySequence" OR "integrityHash"=''
        OR coalesce("previousHash",'')<>coalesce(prior,''))::int AS broken FROM history`;
      return { ...totals, audit, checkedAt: new Date().toISOString() };
    },
    { isolationLevel: "RepeatableRead", timeout: 60000 },
  );
  console.log(JSON.stringify(result));
  if (result.errors || result.audit.broken) process.exitCode = 1;
  else if (!result.posted) {
    console.log("NO DATA - no posted journals to certify");
    process.exitCode = 2;
  }
} catch {
  console.error("Read-only reconciliation failed.");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}

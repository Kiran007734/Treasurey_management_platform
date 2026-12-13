import type { NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { ok, fail } from "@/server/api/response";
import { withAuditedTransaction } from "@/server/audit/audit.service";
import { books, lockBooks } from "@/server/accounting/posting";
import { getDb } from "@/server/db/client";
import { stageFile, authorizeFile } from "@/server/club/evidence";
import { linkFiles } from "@/server/club/link-files";
import { invalid } from "@/server/accounting/rules";
import { z } from "zod";
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireApiContext(req, {
      permission: "documents:upload",
      anyPermissions: ["reimbursements:create", "transactions:create"],
    });
    const size = Number(req.headers.get("content-length"));
    if (!Number.isInteger(size) || size < 1 || size > 10000000)
      invalid("Files must be between 1 byte and 10 MB.");
    const bytes = Buffer.from(await req.arrayBuffer());
    if (bytes.length !== size) invalid("Incomplete file.");
    const data = await stageFile(
      ctx,
      decodeURIComponent(req.headers.get("x-file-name") ?? ""),
      req.headers.get("content-type") ?? "",
      bytes,
    );
    const { result } = await withAuditedTransaction(ctx, async (client) => {
      const file = await books(client).clubEvidence.create({
        data,
        select: { id: true, fileName: true },
      });
      return {
        result: file,
        input: {
          resourceType: "DOCUMENT",
          resourceId: file.id,
          action: "EVIDENCE_UPLOADED",
          metadata: { checksum: data.checksum, size },
        },
      };
    });
    return ok(result, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
export async function GET(req: NextRequest) {
  try {
    const ctx = await requireApiContext(req, { permission: "documents:download" });
    const transactionId = z
      .string()
      .uuid()
      .nullable()
      .parse(req.nextUrl.searchParams.get("transactionId"));
    const reimbursementId = z
      .string()
      .uuid()
      .nullable()
      .parse(req.nextUrl.searchParams.get("reimbursementId"));
    if (!!transactionId === !!reimbursementId) invalid("Select one record.");
    const db = books(getDb());
    const editable = await authorizeFile(db, ctx, transactionId, reimbursementId);
    const files = await db.clubEvidence.findMany({
      where: { organizationId: ctx.organizationId, transactionId, reimbursementId },
      select: { id: true, fileName: true, createdAt: true, size: true },
    });
    return ok({ files, editable }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return fail(e);
  }
}
export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireApiContext(req, { permission: "transactions:create" });
    const { transactionId, ids } = z
      .object({ transactionId: z.string().uuid(), ids: z.array(z.string().uuid()).min(1).max(5) })
      .parse(await req.json());
    await withAuditedTransaction(ctx, async (client) => {
      const db = books(client);
      await lockBooks(db, ctx.organizationId);
      const locked = await db.transaction.updateMany({
        where: {
          id: transactionId,
          organizationId: ctx.organizationId,
          createdBy: ctx.userId,
          status: "DRAFT",
        },
        data: { version: { increment: 1 } },
      });
      if (!locked.count) invalid("Only your own drafts can receive additional files.");
      await linkFiles(db, ctx, ids, { transactionId });
      return {
        result: true,
        input: {
          action: "TRANSACTION_FILES_ADDED",
          resourceType: "TRANSACTION",
          resourceId: transactionId,
          metadata: { ids },
        },
      };
    });
    return ok(true);
  } catch (e) {
    return fail(e);
  }
}

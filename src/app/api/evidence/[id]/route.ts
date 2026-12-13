import type { NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail } from "@/server/api/response";
import { writeAuditLog } from "@/server/audit/audit.service";
import { books } from "@/server/accounting/posting";
import { getDb } from "@/server/db/client";
import { authorizeFile, readFileBytes } from "@/server/club/evidence";
import { AppError } from "@/server/errors/AppError";
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireApiContext(req, { permission: "documents:download" });
    const { id } = await params;
    const db = books(getDb());
    const file = await db.clubEvidence.findFirst({
      where: { id, organizationId: ctx.organizationId },
    });
    if (!file) throw new AppError("NOT_FOUND", "File unavailable.");
    await authorizeFile(db, ctx, file.transactionId, file.reimbursementId);
    const bytes = await readFileBytes(file);
    await writeAuditLog(ctx, { resourceType: "DOCUMENT", resourceId: id, action: "EVIDENCE_READ" });
    const mode = req.nextUrl.searchParams.has("download") ? "attachment" : "inline";
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": file.mime,
        "Content-Disposition": mode + "; filename*=UTF-8''" + encodeURIComponent(file.fileName),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
      },
    });
  } catch (e) {
    return fail(e);
  }
}

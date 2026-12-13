import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { canAccessDocument } from "@/server/documents/document.service";
import { writeAuditLog } from "@/server/audit/audit.service";
import { AppError } from "@/server/errors/AppError";

const receiptInput = z.object({ documentId: z.string().uuid() });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireApiContext(request, { anyPermissions: ["reimbursements:create", "reimbursements:approve"] });
    const parsed = receiptInput.safeParse(await request.json());
    if (!parsed.success) return fail(new AppError("VALIDATION", "A receipt document is required."), 422);
    const { id } = await params;
    const receipt = await withDbTransaction(async (db) => {
      const reimbursement = await delegate(db, "reimbursement").findFirst({ where: { id, organizationId: context.organizationId, ...(context.role === "MEMBER" ? { memberId: context.membershipId } : {}) }, select: { id: true } });
      if (!reimbursement) throw new AppError("NOT_FOUND", "Reimbursement not found in this workspace.");
      const document = await delegate(db, "document").findFirst({ where: { id: parsed.data.documentId, organizationId: context.organizationId, deletedAt: null }, select: { id: true, organizationId: true, uploadedBy: true, status: true, documentType: true, fileUrl: true } }) as { id: string; organizationId: string; uploadedBy: string; status: string; documentType: string; fileUrl: string } | null;
      if (!document) throw new AppError("NOT_FOUND", "Receipt document not found in this workspace.");
      canAccessDocument(context, document as { organizationId: string; uploadedBy: string; status: "UPLOADING" | "SCANNING" | "APPROVED" | "QUARANTINED" | "REJECTED" | "ARCHIVED" | "DELETED" }, "VIEW");
      if (!["RECEIPT", "INVOICE"].includes(document.documentType)) throw new AppError("VALIDATION", "Only receipt or invoice documents can be attached to a reimbursement.");
      if (!["APPROVED", "ARCHIVED"].includes(document.status)) throw new AppError("BUSINESS_RULE", "The receipt must finish security scanning before it can be attached.");
      return delegate(db, "reimbursementReceipt").create({ data: { reimbursementId: id, organizationId: context.organizationId, fileUrl: document.fileUrl, uploadedBy: context.userId } });
    });
    await writeAuditLog(context, { resourceType: "REIMBURSEMENT", resourceId: id, action: "REIMBURSEMENT_RECEIPT_ATTACHED", metadata: { documentId: parsed.data.documentId } });
    return ok(receipt, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}

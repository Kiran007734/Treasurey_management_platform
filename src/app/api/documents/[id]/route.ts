import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { canAccessDocument, transitionDocument } from "@/server/documents/document.service";
import { writeAuditLog } from "@/server/audit/audit.service";

type RouteProps = { params: Promise<{ id: string }> };
const updateInput = z.object({ action: z.enum(["SCAN_APPROVED", "SCAN_REJECTED", "QUARANTINE", "ARCHIVE", "RESTORE", "DELETE"]).optional(), tags: z.array(z.string().trim().min(1).max(40)).max(30).optional(), metadata: z.record(z.string(), z.unknown()).optional(), folderId: z.string().uuid().nullable().optional() });

async function scopedDocument(context: Awaited<ReturnType<typeof requireApiContext>>, id: string) {
  return withDb((db) => delegate(db, "document").findFirst({ where: { id, organizationId: context.organizationId } }));
}

export async function GET(request: NextRequest, { params }: RouteProps) {
  try {
    const context = await requireApiContext(request, { permission: "documents:view" });
    const { id } = await params;
    const document = await scopedDocument(context, id);
    if (!document) return fail(new Error("Document not found."), 404);
    canAccessDocument(context, document as { organizationId: string; uploadedBy: string; status: "UPLOADING" | "SCANNING" | "APPROVED" | "QUARANTINED" | "REJECTED" | "ARCHIVED" | "DELETED" }, "VIEW");
    await withDb((db) => delegate(db, "documentAccessLog").create({ data: { organizationId: context.organizationId, documentId: id, userId: context.userId, action: "VIEW" } }));
    return ok(document);
  } catch (error) { return fail(error, 400); }
}

export async function PATCH(request: NextRequest, { params }: RouteProps) {
  try {
    const context = await requireApiContext(request, { permission: "documents:view" });
    const { id } = await params;
    const parsed = updateInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Document update is invalid."), 422);
    const existing = await scopedDocument(context, id);
    if (!existing) return fail(new Error("Document not found."), 404);
    const current = existing as { organizationId: string; uploadedBy: string; status: "UPLOADING" | "SCANNING" | "APPROVED" | "QUARANTINED" | "REJECTED" | "ARCHIVED" | "DELETED" };
    if (parsed.data.action === "DELETE") canAccessDocument(context, current, "DELETE");
    const status = parsed.data.action ? transitionDocument(current.status, parsed.data.action) : undefined;
    const data = { ...(parsed.data.tags ? { tags: [...new Set(parsed.data.tags)] } : {}), ...(parsed.data.metadata ? { metadata: parsed.data.metadata } : {}), ...(parsed.data.folderId !== undefined ? { folderId: parsed.data.folderId } : {}), ...(status ? { status, ...(status === "ARCHIVED" ? { archivedAt: new Date() } : {}), ...(status === "APPROVED" ? { archivedAt: null } : {}), ...(status === "DELETED" ? { deletedAt: new Date() } : {}) } : {}) };
    const updated = await withDb((db) => delegate(db, "document").update({ where: { id }, data }));
    if (parsed.data.action) await withDb((db) => delegate(db, "documentAccessLog").create({ data: { organizationId: context.organizationId, documentId: id, userId: context.userId, action: parsed.data.action === "DELETE" ? "DELETE" : parsed.data.action === "RESTORE" ? "RESTORE" : "VIEW" } }));
    await writeAuditLog(context, { resourceType: "DOCUMENT", resourceId: id, action: parsed.data.action ? "DOCUMENT_" + parsed.data.action : "DOCUMENT_UPDATED" });
    return ok(updated);
  } catch (error) { return fail(error, 400); }
}

export async function DELETE(request: NextRequest, { params }: RouteProps) {
  try {
    const context = await requireApiContext(request, { permission: "documents:delete" });
    const { id } = await params;
    const existing = await scopedDocument(context, id);
    if (!existing) return fail(new Error("Document not found."), 404);
    canAccessDocument(context, existing as { organizationId: string; uploadedBy: string; status: "UPLOADING" | "SCANNING" | "APPROVED" | "QUARANTINED" | "REJECTED" | "ARCHIVED" | "DELETED" }, "DELETE");
    await withDb((db) => delegate(db, "document").update({ where: { id }, data: { status: "DELETED", deletedAt: new Date() } }));
    await withDb((db) => delegate(db, "documentAccessLog").create({ data: { organizationId: context.organizationId, documentId: id, userId: context.userId, action: "DELETE" } }));
    await writeAuditLog(context, { resourceType: "DOCUMENT", resourceId: id, action: "DOCUMENT_DELETED" });
    return ok({ deleted: true });
  } catch (error) { return fail(error, 400); }
}

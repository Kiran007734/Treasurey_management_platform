import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb, withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { buildDocumentDraft } from "@/server/documents/document.service";
import { writeAuditLog } from "@/server/audit/audit.service";

const documentInput = z.object({
  fileName: z.string().min(1).max(240),
  mimeType: z.string().min(3).max(120),
  fileSize: z.number().int().positive().max(10 * 1024 * 1024),
  fileHash: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
  documentType: z.enum(["VERIFICATION", "RECEIPT", "INVOICE", "CONTRACT", "REPORT", "SPONSORSHIP", "GENERAL"]),
  folderId: z.string().uuid().nullable().optional(),
  eventId: z.string().uuid().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { anyPermissions: ["documents:view", "documents:view:own"] });
    const query = request.nextUrl.searchParams;
    const status = query.get("status");
    const documentType = query.get("type");
    const folderId = query.get("folderId");
    const eventId = query.get("eventId");
    const tag = query.get("tag")?.trim();
    const uploaderId = query.get("uploaderId")?.trim();
    const search = query.get("search")?.trim();
    const documents = await withDb((db) => delegate(db, "document").findMany({ where: { organizationId: context.organizationId, deletedAt: null, ...(context.role === "MEMBER" ? { uploadedBy: context.userId } : {}), ...(status ? { status } : {}), ...(documentType ? { documentType } : {}), ...(folderId ? { folderId } : {}), ...(eventId ? { eventId } : {}), ...(uploaderId && context.role !== "MEMBER" ? { uploadedBy: uploaderId } : {}), ...(tag ? { tags: { has: tag } } : {}), ...(search ? { OR: [{ fileName: { contains: search, mode: "insensitive" } }, { tags: { has: search } }] } : {}) }, orderBy: [{ createdAt: "desc" }, {id:"asc"}], skip: Math.min(2147483647, Math.max(0, Number.parseInt(request.nextUrl.searchParams.get("offset") ?? "0", 10) || 0)), take: 101 }));
    if(!Array.isArray(documents)) throw Error("Documents unavailable");
    return ok(documents.slice(0,100),{headers:{"x-flow-more":String(documents.length>100)}});
  } catch (error) { return fail(error, 400); }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "documents:upload" });
    const parsed = documentInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Document upload metadata is invalid."), 422);
    const documentId = crypto.randomUUID();
    if (parsed.data.folderId) {
      const folder = await withDb((db) => delegate(db, "documentFolder").findFirst({ where: { id: parsed.data.folderId, organizationId: context.organizationId } }));
      if (!folder) return fail(new Error("Document folder not found."), 404);
    }
    if (parsed.data.eventId) {
      const event = await withDb((db) => delegate(db, "event").findFirst({ where: { id: parsed.data.eventId, organizationId: context.organizationId } }));
      if (!event) return fail(new Error("Event not found."), 404);
    }
    if (parsed.data.fileHash) {
      const duplicate = await withDb((db) => delegate(db, "document").findFirst({ where: { organizationId: context.organizationId, fileHash: parsed.data.fileHash, deletedAt: null } }));
      if (duplicate) return fail(new Error("A document with this content already exists in the workspace."), 409);
    }
    const draft = buildDocumentDraft(context, { documentId, fileName: parsed.data.fileName, mimeType: parsed.data.mimeType, fileSize: parsed.data.fileSize, documentType: parsed.data.documentType, folderId: parsed.data.folderId ?? undefined, tags: parsed.data.tags });
    const document = await withDbTransaction(async (db) => {
      const created = await delegate(db, "document").create({ data: { id: documentId, ...draft, fileHash: parsed.data.fileHash ?? draft.fileHash, eventId: parsed.data.eventId ?? null, metadata: parsed.data.metadata, fileUrl: "pending://" + draft.storageKey } });
      await delegate(db, "documentVersion").create({ data: { organizationId: context.organizationId, documentId, version: 1, storageKey: draft.storageKey, fileHash: parsed.data.fileHash ?? draft.fileHash, fileSize: draft.fileSize, mimeType: draft.mimeType, uploadedBy: context.userId } });
      await delegate(db, "documentAccessLog").create({ data: { organizationId: context.organizationId, documentId, userId: context.userId, action: "UPLOAD" } });
      return created;
    });
    await writeAuditLog(context, { resourceType: "DOCUMENT", resourceId: documentId, action: "DOCUMENT_UPLOAD_REGISTERED", metadata: { fileName: draft.fileName, documentType: parsed.data.documentType } });
    return ok(document, { status: 201 });
  } catch (error) { return fail(error, 400); }
}

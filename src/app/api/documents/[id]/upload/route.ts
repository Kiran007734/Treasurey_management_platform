import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { writeAuditLog } from "@/server/audit/audit.service";
import { withDb, withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { createReceiptPipelineJobs } from "@/server/documents/receipt-pipeline.service";
import { s3ConfigurationFromEnvironment, presignDocumentUpload } from "@/server/storage/s3.service";

type RouteProps = { params: Promise<{ id: string }> };

async function findDocument(organizationId: string, id: string) {
  return withDb((db) => delegate(db, "document").findFirst({ where: { id, organizationId, deletedAt: null } }));
}

export async function POST(request: NextRequest, { params }: RouteProps) {
  try {
    const context = await requireApiContext(request, { permission: "documents:upload" });
    const { id } = await params;
    const document = await findDocument(context.organizationId, id);
    if (!document) return fail(new Error("Document not found."), 404);
    const row = document as { status: string; storageKey: string; mimeType: string; fileHash: string };
    if (row.status !== "UPLOADING") return fail(new Error("This document is not waiting for an upload."), 409);
    const configuration = s3ConfigurationFromEnvironment();
    if (!configuration) return fail(new Error("Object storage is not configured."), 503);
    const upload = presignDocumentUpload(configuration, row.storageKey, row.mimeType, row.fileHash || undefined);
    await withDb((db) => delegate(db, "document").update({ where: { id }, data: { fileUrl: `s3://${configuration.bucket}/${row.storageKey}` } }));
    await writeAuditLog(context, { resourceType: "DOCUMENT", resourceId: id, action: "DOCUMENT_UPLOAD_URL_ISSUED" });
    return ok({ uploadUrl: upload.url, headers: upload.headers, expiresAt: upload.expiresAt });
  } catch (error) { return fail(error, 400); }
}

export async function PATCH(request: NextRequest, { params }: RouteProps) {
  try {
    const context = await requireApiContext(request, { permission: "documents:upload" });
    const { id } = await params;
    const document = await findDocument(context.organizationId, id);
    if (!document) return fail(new Error("Document not found."), 404);
    const row = document as { status: string; documentType: string; storageKey: string; fileHash: string };
    if (row.status === "SCANNING") return ok({ documentId: id, status: "SCANNING" });
    if (row.status !== "UPLOADING") return fail(new Error("This document cannot be completed in its current lifecycle state."), 409);
    const jobs = createReceiptPipelineJobs({ organizationId: context.organizationId, documentId: id }).map((job) => ({ ...job, payload: { ...job.payload, documentType: row.documentType, storageKey: row.storageKey, expectedSha256: row.fileHash } }));
    await withDbTransaction(async (db) => {
      await delegate(db, "document").update({ where: { id }, data: { status: "SCANNING" } });
      await Promise.all(jobs.map((job) => delegate(db, "job").create({ data: job })));
      return delegate(db, "documentAccessLog").create({ data: { organizationId: context.organizationId, documentId: id, userId: context.userId, action: "UPLOAD", ipAddress: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null, device: request.headers.get("user-agent") ?? null } });
    });
    await writeAuditLog(context, { resourceType: "DOCUMENT", resourceId: id, action: "DOCUMENT_UPLOAD_COMPLETED", metadata: { pipelineJobs: jobs.map((job) => job.type) } });
    return ok({ documentId: id, status: "SCANNING" });
  } catch (error) { return fail(error, 400); }
}

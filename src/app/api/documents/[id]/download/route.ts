import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { canAccessDocument, watermarkClaims } from "@/server/documents/document.service";
import { createSignedStorageToken } from "@/server/storage/storage.service";
import { presignDocumentDownload, s3ConfigurationFromEnvironment } from "@/server/storage/s3.service";
import { writeAuditLog } from "@/server/audit/audit.service";

type RouteProps = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteProps) {
  try {
    const context = await requireApiContext(request, { permission: "documents:download" });
    const { id } = await params;
    const document = await withDb((db) => delegate(db, "document").findFirst({ where: { id, organizationId: context.organizationId, deletedAt: null } }));
    if (!document) return fail(new Error("Document not found."), 404);
    const row = document as { organizationId: string; uploadedBy: string; status: "UPLOADING" | "SCANNING" | "APPROVED" | "QUARANTINED" | "REJECTED" | "ARCHIVED" | "DELETED"; storageKey: string; fileName: string; mimeType: string };
    canAccessDocument(context, row, "DOWNLOAD");
    if (row.status !== "APPROVED" && row.status !== "ARCHIVED") return fail(new Error("Document is not available for download."), 409);
    const secret = process.env.STORAGE_SIGNING_SECRET ?? process.env.NEXTAUTH_SECRET ?? "development-storage-secret";
    const expiresAt = Date.now() + 5 * 60 * 1000;
    const token = createSignedStorageToken({ storageKey: row.storageKey, organizationId: context.organizationId, userId: context.userId, expiresAt }, secret);
    await withDb((db) => delegate(db, "documentAccessLog").create({ data: { organizationId: context.organizationId, documentId: id, userId: context.userId, action: "DOWNLOAD", ipAddress: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null, device: request.headers.get("user-agent") ?? null } }));
    await writeAuditLog(context, { resourceType: "DOCUMENT", resourceId: id, action: "DOCUMENT_DOWNLOADED" });
    const configuration = s3ConfigurationFromEnvironment();
    const download = configuration ? presignDocumentDownload(configuration, row.storageKey) : undefined;
    return ok({ fileName: row.fileName, mimeType: row.mimeType, storageKey: row.storageKey, token, expiresAt: download?.expiresAt ?? expiresAt, downloadUrl: download?.url, watermark: watermarkClaims({ userName: context.userId, email: "workspace-member", organization: context.organizationId, sessionId: context.sessionId ?? "unknown", documentId: id }) });
  } catch (error) { return fail(error, 400); }
}

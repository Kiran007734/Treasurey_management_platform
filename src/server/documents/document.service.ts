import { assertTenantResource, type TenantContext } from "@/server/tenant/context";
import { validateFile, contentHash, organizationStorageKey } from "@/server/storage/storage.service";

export type DocumentLifecycle = "UPLOADING" | "SCANNING" | "APPROVED" | "QUARANTINED" | "REJECTED" | "ARCHIVED" | "DELETED";
export type DocumentAccessAction = "UPLOAD" | "VIEW" | "DOWNLOAD" | "SHARE" | "EXPORT" | "DELETE" | "RESTORE";

export function buildDocumentDraft(context: TenantContext, input: { documentId: string; fileName: string; mimeType: string; fileSize: number; documentType: string; folderId?: string; content?: Uint8Array | string; tags?: string[] }) {
  assertTenantResource(context, context.organizationId);
  const file = validateFile(input);
  const hash = input.content ? contentHash(input.content) : "";
  return { organizationId: context.organizationId, uploadedBy: context.userId, fileName: file.fileName, mimeType: file.mimeType, fileSize: file.fileSize, fileHash: hash, storageKey: organizationStorageKey(context.organizationId, input.documentId, 1, file.fileName), documentType: input.documentType, folderId: input.folderId, tags: [...new Set(input.tags ?? [])].slice(0, 30), status: "UPLOADING" as const, currentVersion: 1 };
}

export function transitionDocument(current: DocumentLifecycle, event: "SCAN_APPROVED" | "SCAN_REJECTED" | "QUARANTINE" | "ARCHIVE" | "RESTORE" | "DELETE") {
  const transitions: Record<DocumentLifecycle, Partial<Record<typeof event, DocumentLifecycle>>> = {
    UPLOADING: { SCAN_APPROVED: "APPROVED", SCAN_REJECTED: "REJECTED", QUARANTINE: "QUARANTINED" },
    SCANNING: { SCAN_APPROVED: "APPROVED", SCAN_REJECTED: "REJECTED", QUARANTINE: "QUARANTINED" },
    APPROVED: { ARCHIVE: "ARCHIVED", DELETE: "DELETED" },
    QUARANTINED: { SCAN_APPROVED: "APPROVED", SCAN_REJECTED: "REJECTED" },
    REJECTED: { DELETE: "DELETED" },
    ARCHIVED: { RESTORE: "APPROVED", DELETE: "DELETED" },
    DELETED: {},
  };
  const next = transitions[current][event];
  if (!next) throw new Error("Document lifecycle transition is not permitted.");
  return next;
}

export function detectDuplicateDocument(input: { fileHash: string; fileName: string; amount?: string; invoiceNumber?: string }, candidates: Array<{ id: string; fileHash: string; fileName: string; amount?: string; invoiceNumber?: string }>) {
  return candidates.map((candidate) => {
    let score = 0;
    if (input.fileHash && input.fileHash === candidate.fileHash) score += 0.65;
    if (input.fileName.toLowerCase() === candidate.fileName.toLowerCase()) score += 0.15;
    if (input.amount && input.amount === candidate.amount) score += 0.1;
    if (input.invoiceNumber && input.invoiceNumber === candidate.invoiceNumber) score += 0.1;
    return { candidate, score };
  }).filter((match) => match.score >= 0.65).sort((a, b) => b.score - a.score);
}

export function canAccessDocument(context: TenantContext, document: { organizationId: string; uploadedBy: string; status: DocumentLifecycle }, action: DocumentAccessAction) {
  assertTenantResource(context, document.organizationId);
  if (context.role === "MEMBER" && document.uploadedBy !== context.userId) throw new Error("Members can only access documents they uploaded.");
  if (document.status === "DELETED" && action !== "RESTORE") throw new Error("Deleted documents cannot be accessed.");
  if (action === "DELETE" && !["CLUB_ADMIN", "TREASURER", "PRESIDENT"].includes(context.role)) throw new Error("Only privileged workspace roles can delete documents.");
  return true;
}

export function watermarkClaims(input: { userName: string; email: string; organization: string; sessionId: string; documentId: string; generatedAt?: Date }) {
  return { ...input, generatedAt: (input.generatedAt ?? new Date()).toISOString(), text: "FLOW · " + input.organization + " · " + input.email + " · " + input.documentId };
}

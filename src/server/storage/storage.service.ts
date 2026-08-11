import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const allowedFileTypes = {
  "application/pdf": [".pdf"],
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "text/csv": [".csv"],
} as const;

export function normalizeFileName(fileName: string) {
  const normalized = fileName.normalize("NFKC").replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-");
  if (!normalized || normalized === "." || normalized === "..") throw new Error("File name is invalid.");
  return normalized.slice(0, 180);
}

export function validateFile(input: { fileName: string; mimeType: string; fileSize: number; maxBytes?: number }) {
  const fileName = normalizeFileName(input.fileName);
  const extension = "." + (fileName.split(".").pop() ?? "").toLowerCase();
  const extensions = allowedFileTypes[input.mimeType as keyof typeof allowedFileTypes];
  if (!extensions || !extensions.includes(extension as never)) throw new Error("File type and extension do not match an allowed document type.");
  if (input.fileSize <= 0 || input.fileSize > (input.maxBytes ?? 10 * 1024 * 1024)) throw new Error("File size is outside the permitted limit.");
  return { fileName, mimeType: input.mimeType, fileSize: input.fileSize, extension };
}

export function contentHash(content: Uint8Array | string) {
  return createHash("sha256").update(content).digest("hex");
}

export function organizationStorageKey(organizationId: string, documentId: string, version: number, fileName: string) {
  if (!/^[a-f0-9-]{16,}$/i.test(organizationId) || !/^[a-f0-9-]{16,}$/i.test(documentId)) throw new Error("Storage identifiers are invalid.");
  return "organizations/" + organizationId + "/documents/" + documentId + "/v" + version + "/" + normalizeFileName(fileName);
}

export function createSignedStorageToken(input: { storageKey: string; organizationId: string; userId: string; expiresAt: number }, secret: string) {
  const payload = [input.storageKey, input.organizationId, input.userId, input.expiresAt].join("|");
  return input.expiresAt + "." + createHmac("sha256", secret).update(payload).digest("hex");
}

export function verifySignedStorageToken(input: { token: string; storageKey: string; organizationId: string; userId: string; secret: string; now?: number }) {
  const [expiresAtValue, signature] = input.token.split(".");
  const expiresAt = Number(expiresAtValue);
  if (!Number.isFinite(expiresAt) || expiresAt < (input.now ?? Date.now())) throw new Error("Storage token has expired.");
  const expected = createSignedStorageToken({ storageKey: input.storageKey, organizationId: input.organizationId, userId: input.userId, expiresAt }, input.secret).split(".")[1];
  if (!signature || signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new Error("Storage token is invalid.");
  return true;
}

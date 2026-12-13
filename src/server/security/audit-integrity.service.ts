import { createHash, createHmac } from "node:crypto";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { auditSigningKey } from "@/server/security/runtime-secrets";

export type IntegrityAuditEntry = { id: string; organizationId: string; action: string; resourceId: string; createdAt: Date; metadata?: Record<string, unknown>; previousHash?: string; hash?: string };

// JSONB can reorder object keys. Sign a stable representation for new writes.
function stableMetadata(metadata: Record<string, unknown> | undefined) {
  if (!metadata) return undefined;
  return JSON.parse(JSON.stringify(metadata, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
      : value
  ));
}

export function auditEntryHash(entry: Omit<IntegrityAuditEntry, "hash">, previousHash = "", signingKey?: string) {
  return signEntry({ ...entry, metadata: stableMetadata(entry.metadata) }, previousHash, signingKey);
}

function signEntry(entry: Omit<IntegrityAuditEntry, "hash">, previousHash: string, signingKey?: string) {
  const payload = JSON.stringify({ ...entry, createdAt: entry.createdAt.toISOString(), previousHash });
  const key = signingKey?.trim() || auditSigningKey();
  return key ? createHmac("sha256", key).update(payload).digest("hex") : createHash("sha256").update(payload).digest("hex");
}

export function chainAuditEntries(entries: IntegrityAuditEntry[]) {
  let previousHash = "";
  return entries.map((entry) => {
    const chainPreviousHash = previousHash;
    const hash = auditEntryHash({ ...entry, previousHash: chainPreviousHash }, chainPreviousHash);
    previousHash = hash;
    return { ...entry, previousHash: chainPreviousHash, hash };
  });
}

export function verifyAuditChain(entries: IntegrityAuditEntry[]) {
  let previousHash = "";
  for (const entry of entries) {
    if (entry.organizationId === "") return false;
    const { hash, ...withoutHash } = entry;
    if (!hash || entry.previousHash !== previousHash) return false;
    // Retain verification of historical, insertion-ordered signatures.
    if (hash !== auditEntryHash(withoutHash, previousHash) && hash !== signEntry(withoutHash, previousHash)) return false;
    previousHash = hash;
  }
  return true;
}

type StoredAuditRow = { id: string; organizationId: string; actorId: string; action: string; resourceId: string; metadata?: unknown; createdAt: Date; integritySequence: number; previousHash?: string | null; integrityHash: string };

export async function verifyStoredAuditChain(organizationId: string) {
  if (process.env.NODE_ENV === "production" && !process.env.AUDIT_SIGNING_KEY) throw new Error("AUDIT_SIGNING_KEY is required for audit verification.");
  const rows = await withDb((db) => delegate(db, "auditLog").findMany({ where: { organizationId }, select: { id: true, organizationId: true, actorId: true, action: true, resourceId: true, metadata: true, createdAt: true, integritySequence: true, previousHash: true, integrityHash: true }, orderBy: { integritySequence: "asc" }, take: 100_001 })) as StoredAuditRow[];
  const entries = rows.map((row) => ({ id: row.id, organizationId: row.organizationId, action: row.action, resourceId: row.resourceId, metadata: row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? row.metadata as Record<string, unknown> : undefined, createdAt: row.createdAt, previousHash: row.previousHash ?? "", hash: row.integrityHash }));
  const contiguous = rows.every((row, index) => row.integritySequence === index + 1);
  return { valid: rows.length <= 100_000 && contiguous && verifyAuditChain(entries), truncated: rows.length > 100_000, contiguous, count: rows.length, verifiedAt: new Date().toISOString() };
}

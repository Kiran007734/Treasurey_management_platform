import { createHash, createHmac } from "node:crypto";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";

export type IntegrityAuditEntry = { id: string; organizationId: string; action: string; resourceId: string; createdAt: Date; metadata?: Record<string, unknown>; previousHash?: string; hash?: string };

export function auditEntryHash(entry: Omit<IntegrityAuditEntry, "hash">, previousHash = "", signingKey = process.env.AUDIT_SIGNING_KEY ?? "") {
  const payload = JSON.stringify({ ...entry, createdAt: entry.createdAt.toISOString(), previousHash });
  return signingKey ? createHmac("sha256", signingKey).update(payload).digest("hex") : createHash("sha256").update(payload).digest("hex");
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
    const expected = auditEntryHash(withoutHash, previousHash);
    if (hash !== expected) return false;
    previousHash = expected;
  }
  return true;
}

type StoredAuditRow = { id: string; organizationId: string; actorId: string; action: string; resourceId: string; metadata?: unknown; createdAt: Date; integritySequence: number; previousHash?: string | null; integrityHash: string };

export async function verifyStoredAuditChain(organizationId: string) {
  if (process.env.NODE_ENV === "production" && !process.env.AUDIT_SIGNING_KEY) throw new Error("AUDIT_SIGNING_KEY is required for audit verification.");
  const rows = await withDb((db) => delegate(db, "auditLog").findMany({ where: { organizationId }, select: { id: true, organizationId: true, actorId: true, action: true, resourceId: true, metadata: true, createdAt: true, integritySequence: true, previousHash: true, integrityHash: true }, orderBy: { integritySequence: "asc" }, take: 100_000 })) as StoredAuditRow[];
  const entries = rows.map((row) => ({ id: row.id, organizationId: row.organizationId, action: row.action, resourceId: row.resourceId, metadata: row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? row.metadata as Record<string, unknown> : undefined, createdAt: row.createdAt, previousHash: row.previousHash ?? "", hash: row.integrityHash }));
  const contiguous = rows.every((row, index) => row.integritySequence === index + 1);
  return { valid: contiguous && verifyAuditChain(entries), contiguous, count: rows.length, verifiedAt: new Date().toISOString() };
}

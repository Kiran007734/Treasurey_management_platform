import { randomUUID, createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFile, unlink } from "node:fs/promises";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import {
  presignDocumentUpload,
  presignDocumentDownload,
  s3ConfigurationFromEnvironment,
} from "@/server/storage/s3.service";
import { scanDisposition } from "@/server/documents/receipt-pipeline.service";
import { invalid } from "@/server/accounting/rules";
import type { Prisma, ClubEvidence } from "@prisma/client";
import type { TenantContext } from "@/server/tenant/context";
import { hasPermission } from "@/server/permissions/rbac";
import { AppError } from "@/server/errors/AppError";

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const key = (org: string, id: string) => org + "/club-evidence/" + id;
function config() {
  const c = s3ConfigurationFromEnvironment();
  if (!c) invalid("Private storage is unavailable.");
  return c;
}
export async function validateFile(fileName: string, mime: string, bytes: Buffer) {
  if (
    !bytes.length ||
    bytes.length > 10000000 ||
    fileName.length > 160 ||
    /[\x00-\x1f/\\]/.test(fileName)
  )
    invalid("Choose a valid file up to 10 MB.");
  const ext = fileName.toLowerCase().split(".").pop();
  try {
    if (
      mime === "application/pdf" &&
      ext === "pdf" &&
      bytes.subarray(0, 5).toString() === "%PDF-" &&
      bytes.subarray(-1024).includes("%%EOF")
    ) {
      const pdf = await PDFDocument.load(bytes, {
        throwOnInvalidObject: true,
        updateMetadata: false,
      });
      if (
        pdf.getPageCount() > 0 &&
        !pdf.isEncrypted &&
        !/\/(JavaScript|JS|OpenAction|Launch|EmbeddedFiles|RichMedia|XFA)\b/.test(
          bytes.toString("latin1"),
        )
      )
        return;
    } else if (
      (mime === "image/png" && ext === "png") ||
      (mime === "image/jpeg" && (ext === "jpg" || ext === "jpeg"))
    ) {
      const image = sharp(bytes, { limitInputPixels: 25000000, failOn: "warning" });
      const meta = await image.metadata();
      if (meta.format === mime.split("/")[1]) {
        await image.stats();
        return;
      }
    }
  } catch {
    invalid("File is corrupt, protected or unreadable.");
  }
  invalid("Use a valid PDF, JPG, JPEG or PNG matching its file type.");
}
async function scan(
  bytes: Buffer,
  path: string,
  organizationId: string,
  id: string,
  storageKey: string,
) {
  if (process.env.CLAMAV_URL) {
    const res = await fetch(process.env.CLAMAV_URL.replace(/\/$/, "") + "/scan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ organizationId, documentId: id, storageKey }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok || scanDisposition(await res.json()) !== "APPROVED")
      invalid("File did not pass security scanning.");
    return;
  }
  if (process.platform !== "win32" || process.env.FLOW_ENVIRONMENT !== "local")
    invalid("Security scanner unavailable.");
  await writeFile(path, bytes, { flag: "wx", mode: 0o600 });
  try {
    const { stdout } = await promisify(execFile)(
      join(process.env.ProgramFiles!, "Windows Defender", "MpCmdRun.exe"),
      ["-Scan", "-ScanType", "3", "-File", path],
      { windowsHide: true, timeout: 45000 },
    );
    if (!stdout.includes("found no threats")) invalid("Security scan inconclusive.");
  } catch {
    invalid("Windows Defender could not clear this file.");
  } finally {
    await unlink(path).catch(() => undefined);
  }
}
export async function stageFile(ctx: TenantContext, fileName: string, mime: string, bytes: Buffer) {
  await validateFile(fileName, mime, bytes);
  const id = randomUUID(),
    storageKey = key(ctx.organizationId, id);
  const req = presignDocumentUpload(config(), storageKey, mime);
  const path = join(/* turbopackIgnore: true */ tmpdir(), id + (mime==="application/pdf"?".pdf":mime==="image/jpeg"?".jpg":".png"));
  if (!process.env.CLAMAV_URL) await scan(bytes, path, ctx.organizationId, id, storageKey);
  const res = await fetch(req.url, {
    method: "PUT",
    headers: req.headers,
    body: new Uint8Array(bytes),
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) invalid("Private upload failed.");
  if (process.env.CLAMAV_URL) await scan(bytes, path, ctx.organizationId, id, storageKey);
  return {
    id,
    organizationId: ctx.organizationId,
    uploadedBy: ctx.userId,
    fileName,
    mime,
    size: bytes.length,
    checksum: sha(bytes),
  };
}
export async function readFileBytes(file: ClubEvidence) {
  const req = presignDocumentDownload(config(), key(file.organizationId, file.id));
  const res = await fetch(req.url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) invalid("File unavailable.");
  const bytes = Buffer.from(await res.arrayBuffer());
  if (file.size !== bytes.length || sha(bytes) !== file.checksum)
    invalid("File integrity check failed.");
  return bytes;
}
export async function authorizeFile(
  db: Prisma.TransactionClient,
  ctx: TenantContext,
  transactionId: string | null,
  reimbursementId: string | null,
) {
  const organizationId = ctx.organizationId;
  if (transactionId && hasPermission(ctx, "transactions:view")) {
    const tx = await db.transaction.findFirst({ where: { id: transactionId, organizationId } });
    if (tx)
      return (
        tx.status === "DRAFT" &&
        tx.createdBy === ctx.userId &&
        hasPermission(ctx, "transactions:create")
      );
  }
  if (reimbursementId) {
    const claim = await db.reimbursement.findFirst({
      where: { id: reimbursementId, organizationId },
    });
    if (
      claim &&
      (claim.memberId === ctx.membershipId || hasPermission(ctx, "reimbursements:approve"))
    )
      return false;
  }
  throw new AppError("FORBIDDEN", "File access denied.");
}

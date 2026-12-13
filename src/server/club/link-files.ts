import type { Prisma } from "@prisma/client";
import type { TenantContext } from "@/server/tenant/context";
import { invalid } from "@/server/accounting/rules";

export async function linkFiles(
  db: Prisma.TransactionClient,
  ctx: TenantContext,
  ids: string[],
  target: { transactionId: string } | { reimbursementId: string },
) {
  if (!ids.length) return;
  const organizationId = ctx.organizationId,
    uploadedBy = ctx.userId;
  const existing = await db.clubEvidence.count({ where: { organizationId, ...target } });
  if (existing + ids.length > 5) invalid("Up to five files per record.");
  for (const id of ids) {
    const linked = await db.clubEvidence.updateMany({
      where: {
        id,
        organizationId,
        uploadedBy,
        transactionId: null,
        reimbursementId: null,
        createdAt: { gte: new Date(Date.now() - 86400000) },
      },
      data: target,
    });
    if (!linked.count) invalid("Upload expired, unavailable or already linked.");
    const file = await db.clubEvidence.findUniqueOrThrow({ where: { id } });
    const base = { organizationId, uploadedBy, fileUrl: "/api/evidence/" + id };
    if ("transactionId" in target)
      await db.transactionAttachment.create({
        data: { ...base, ...target, fileSize: file.size, fileType: file.mime },
      });
    else await db.reimbursementReceipt.create({ data: { ...base, ...target } });
  }
}

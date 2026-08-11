import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { verifyStoredAuditChain } from "@/server/security/audit-integrity.service";
import { writeAuditLog } from "@/server/audit/audit.service";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "security:manage", stepUpAction: "security:integrity" });
    const report = await verifyStoredAuditChain(context.organizationId);
    await writeAuditLog(context, { resourceType: "SECURITY", resourceId: "audit-chain", action: "AUDIT_INTEGRITY_VERIFIED", metadata: report });
    return ok(report);
  } catch (error) {
    return fail(error, 400);
  }
}

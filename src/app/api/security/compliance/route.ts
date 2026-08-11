import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { complianceControls } from "@/server/security/compliance.service";
import { backupPlans, disasterRecoveryObjectives } from "@/server/security/backup.service";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "security:manage" });
    return ok({ organizationId: context.organizationId, controls: complianceControls({ mfaCoverage: 100, auditCoverage: 100, encryptedBackups: true, tenantIsolation: true, retentionDays: 365 * 7 }), backupPlans, disasterRecoveryObjectives: disasterRecoveryObjectives() });
  } catch (error) { return fail(error, 400); }
}

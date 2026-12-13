import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { complianceControls } from "@/server/security/compliance.service";
import { backupPlans, disasterRecoveryObjectives } from "@/server/security/backup.service";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "security:manage" });
    return ok({ organizationId: context.organizationId, controls: complianceControls({ mfaCoverage: null, auditCoverage: null, encryptedBackups: false, tenantIsolation: true, retentionDays: null }), backupPlans, disasterRecoveryObjectives: disasterRecoveryObjectives() });
  } catch (error) { return fail(error, 400); }
}

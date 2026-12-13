export type ComplianceControl = { id: string; name: string; owner: string; status: "READY" | "REVIEW" | "MISSING"; evidence: string };

export function complianceControls(input: { mfaCoverage: number | null; auditCoverage: number | null; encryptedBackups: boolean; tenantIsolation: boolean; retentionDays: number | null }): ComplianceControl[] {
  return [
    { id: "access-mfa", name: "Privileged access MFA", owner: "Security", status: input.mfaCoverage !== null && input.mfaCoverage >= 100 ? "READY" : "REVIEW", evidence: input.mfaCoverage === null ? "MFA coverage requires verified identity-provider and membership data." : `${input.mfaCoverage}% of privileged members have MFA enabled.` },
    { id: "audit-integrity", name: "Immutable audit history", owner: "Governance", status: input.auditCoverage !== null && input.auditCoverage >= 100 ? "READY" : "REVIEW", evidence: input.auditCoverage === null ? "Audit coverage requires a completed production workflow review." : `${input.auditCoverage}% of sensitive writes emit audit records.` },
    { id: "backup-encryption", name: "Encrypted disaster recovery backups", owner: "Platform Security", status: input.encryptedBackups ? "READY" : "MISSING", evidence: input.encryptedBackups ? "Backup plans require encryption and a separate region." : "Backup encryption is not configured." },
    { id: "tenant-isolation", name: "Tenant boundary enforcement", owner: "Platform Security", status: input.tenantIsolation ? "READY" : "MISSING", evidence: input.tenantIsolation ? "API and data access are scoped by organization context." : "Tenant isolation requires remediation." },
    { id: "retention", name: "Financial record retention", owner: "Compliance", status: input.retentionDays !== null && input.retentionDays >= 365 * 7 ? "READY" : "REVIEW", evidence: input.retentionDays === null ? "Retention duration requires a verified production policy." : `${input.retentionDays} days configured for financial records.` },
  ];
}

export function retentionDeadline(createdAt: Date, retentionDays: number) {
  return new Date(createdAt.getTime() + retentionDays * 86_400_000);
}

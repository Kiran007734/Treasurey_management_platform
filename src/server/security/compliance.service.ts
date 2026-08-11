export type ComplianceControl = { id: string; name: string; owner: string; status: "READY" | "REVIEW" | "MISSING"; evidence: string };

export function complianceControls(input: { mfaCoverage: number; auditCoverage: number; encryptedBackups: boolean; tenantIsolation: boolean; retentionDays: number }): ComplianceControl[] {
  return [
    { id: "access-mfa", name: "Privileged access MFA", owner: "Security", status: input.mfaCoverage >= 100 ? "READY" : "REVIEW", evidence: `${input.mfaCoverage}% of privileged members have MFA enabled.` },
    { id: "audit-integrity", name: "Immutable audit history", owner: "Governance", status: input.auditCoverage >= 100 ? "READY" : "REVIEW", evidence: `${input.auditCoverage}% of sensitive writes emit audit records.` },
    { id: "backup-encryption", name: "Encrypted disaster recovery backups", owner: "Platform Security", status: input.encryptedBackups ? "READY" : "MISSING", evidence: input.encryptedBackups ? "Backup plans require encryption and a separate region." : "Backup encryption is not configured." },
    { id: "tenant-isolation", name: "Tenant boundary enforcement", owner: "Platform Security", status: input.tenantIsolation ? "READY" : "MISSING", evidence: input.tenantIsolation ? "API and data access are scoped by organization context." : "Tenant isolation requires remediation." },
    { id: "retention", name: "Financial record retention", owner: "Compliance", status: input.retentionDays >= 365 * 7 ? "READY" : "REVIEW", evidence: `${input.retentionDays} days configured for financial records.` },
  ];
}

export function retentionDeadline(createdAt: Date, retentionDays: number) {
  return new Date(createdAt.getTime() + retentionDays * 86_400_000);
}

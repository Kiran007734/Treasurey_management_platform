import { createHash } from "node:crypto";

export type BackupPlan = { scope: "DATABASE" | "STORAGE" | "CONFIGURATION"; cadence: "HOURLY" | "DAILY" | "WEEKLY"; retentionDays: number; encrypted: true; separateRegion: true; verificationStatus: "NOT_VERIFIED" | "VERIFIED" };

export const backupPlans: BackupPlan[] = [
  { scope: "DATABASE", cadence: "HOURLY", retentionDays: 30, encrypted: true, separateRegion: true, verificationStatus: "NOT_VERIFIED" },
  { scope: "STORAGE", cadence: "DAILY", retentionDays: 90, encrypted: true, separateRegion: true, verificationStatus: "NOT_VERIFIED" },
  { scope: "CONFIGURATION", cadence: "DAILY", retentionDays: 365, encrypted: true, separateRegion: true, verificationStatus: "NOT_VERIFIED" },
];

export function backupChecksum(content: Uint8Array | string) {
  return createHash("sha256").update(content).digest("hex");
}

export function verifyBackup(input: { content: Uint8Array | string; expectedChecksum: string; encrypted: boolean }) {
  return input.encrypted && backupChecksum(input.content) === input.expectedChecksum;
}

export function disasterRecoveryObjectives() {
  return { recoveryPointObjectiveMinutes: 60, recoveryTimeObjectiveMinutes: 120, restoreOrder: ["DATABASE", "STORAGE", "CONFIGURATION"] as const, communicationOwner: "Platform Security" };
}

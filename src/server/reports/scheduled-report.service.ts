export type ScheduledReportFrequency = "DAILY" | "WEEKLY" | "MONTHLY" | "SEMESTER" | "ANNUAL";

export function nextScheduledRun(frequency: ScheduledReportFrequency, from = new Date()) {
  const next = new Date(from);
  if (frequency === "DAILY") next.setDate(next.getDate() + 1);
  if (frequency === "WEEKLY") next.setDate(next.getDate() + 7);
  if (frequency === "MONTHLY") next.setMonth(next.getMonth() + 1);
  if (frequency === "SEMESTER") next.setMonth(next.getMonth() + 6);
  if (frequency === "ANNUAL") next.setFullYear(next.getFullYear() + 1);
  next.setHours(8, 0, 0, 0);
  return next;
}

export function createScheduledReportPlan(input: { name: string; frequency: ScheduledReportFrequency; recipients: string[]; nextRunAt?: Date }) {
  return { ...input, name: input.name.trim(), recipients: [...new Set(input.recipients.map((recipient) => recipient.trim().toLowerCase()).filter(Boolean))], nextRunAt: input.nextRunAt ?? nextScheduledRun(input.frequency), isActive: true };
}

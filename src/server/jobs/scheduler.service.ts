export type ScheduledTask = "DUE_REPORTS" | "DAILY_SNAPSHOT" | "WEEKLY_ANALYTICS" | "MONTHLY_REPORT" | "SEMESTER_REPORT" | "ANNUAL_REPORT" | "BUDGET_CHECK" | "APPROVAL_REMINDER" | "SPONSOR_REMINDER" | "SESSION_CLEANUP" | "EXPORT_CLEANUP" | "BACKUP_VERIFY";
export type TaskCadence = "HOURLY" | "DAILY" | "WEEKLY" | "MONTHLY" | "SEMESTER" | "ANNUAL";

export const scheduledTasks: Array<{ task: ScheduledTask; cadence: TaskCadence }> = [
  { task: "DUE_REPORTS", cadence: "HOURLY" },
  { task: "DAILY_SNAPSHOT", cadence: "DAILY" }, { task: "WEEKLY_ANALYTICS", cadence: "WEEKLY" }, { task: "MONTHLY_REPORT", cadence: "MONTHLY" }, { task: "SEMESTER_REPORT", cadence: "SEMESTER" }, { task: "ANNUAL_REPORT", cadence: "ANNUAL" }, { task: "BUDGET_CHECK", cadence: "DAILY" }, { task: "APPROVAL_REMINDER", cadence: "DAILY" }, { task: "SPONSOR_REMINDER", cadence: "DAILY" }, { task: "SESSION_CLEANUP", cadence: "HOURLY" }, { task: "EXPORT_CLEANUP", cadence: "DAILY" }, { task: "BACKUP_VERIFY", cadence: "DAILY" },
];

export function nextTaskAt(cadence: TaskCadence, from = new Date()) {
  const next = new Date(from);
  if (cadence === "HOURLY") next.setHours(next.getHours() + 1, 0, 0, 0);
  if (cadence === "DAILY") { next.setDate(next.getDate() + 1); next.setHours(2, 0, 0, 0); }
  if (cadence === "WEEKLY") { next.setDate(next.getDate() + 7); next.setHours(3, 0, 0, 0); }
  if (cadence === "MONTHLY") { next.setMonth(next.getMonth() + 1, 1); next.setHours(4, 0, 0, 0); }
  if (cadence === "SEMESTER") { next.setMonth(next.getMonth() + 6, 1); next.setHours(4, 0, 0, 0); }
  if (cadence === "ANNUAL") { next.setFullYear(next.getFullYear() + 1, 0, 1); next.setHours(4, 0, 0, 0); }
  return next;
}

function scheduledWindow(cadence: TaskCadence, now: Date) {
  const window = new Date(now);
  window.setUTCMinutes(0, 0, 0);
  if (cadence === "DAILY") window.setUTCHours(2, 0, 0, 0);
  if (cadence === "WEEKLY") { window.setUTCDate(window.getUTCDate() - window.getUTCDay()); window.setUTCHours(3, 0, 0, 0); }
  if (cadence === "MONTHLY") { window.setUTCDate(1); window.setUTCHours(4, 0, 0, 0); }
  if (cadence === "SEMESTER") { window.setUTCMonth(window.getUTCMonth() < 6 ? 0 : 6, 1); window.setUTCHours(4, 0, 0, 0); }
  if (cadence === "ANNUAL") { window.setUTCMonth(0, 1); window.setUTCHours(4, 0, 0, 0); }
  return window;
}

export function dueTasks(now = new Date()) {
  return scheduledTasks.filter((task) => scheduledWindow(task.cadence, now) <= now);
}

export function taskScheduledFor(task: ScheduledTask, now = new Date()) {
  const config = scheduledTasks.find((item) => item.task === task);
  if (!config) throw new Error("Unknown scheduled task.");
  return scheduledWindow(config.cadence, now);
}

export function schedulerJobType(task: ScheduledTask) {
  const types: Record<ScheduledTask, "SNAPSHOT" | "AI_ANALYSIS" | "SCHEDULED_REPORT" | "REMINDER" | "CLEANUP"> = {
    DUE_REPORTS: "SCHEDULED_REPORT",
    DAILY_SNAPSHOT: "SNAPSHOT", WEEKLY_ANALYTICS: "AI_ANALYSIS", MONTHLY_REPORT: "SCHEDULED_REPORT", SEMESTER_REPORT: "SCHEDULED_REPORT", ANNUAL_REPORT: "SCHEDULED_REPORT", BUDGET_CHECK: "REMINDER", APPROVAL_REMINDER: "REMINDER", SPONSOR_REMINDER: "REMINDER", SESSION_CLEANUP: "CLEANUP", EXPORT_CLEANUP: "CLEANUP", BACKUP_VERIFY: "CLEANUP",
  };
  return types[task];
}

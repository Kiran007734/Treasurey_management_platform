export type JobType = "EMAIL" | "NOTIFICATION" | "REPORT" | "PDF" | "EXCEL" | "OCR" | "WATERMARK" | "VIRUS_SCAN" | "SNAPSHOT" | "SCHEDULED_REPORT" | "REMINDER" | "WEBHOOK" | "INTEGRATION_SYNC" | "AI_ANALYSIS" | "CLEANUP";
export type JobPriority = "LOW" | "NORMAL" | "HIGH" | "CRITICAL";
export type JobStatus = "QUEUED" | "PROCESSING" | "SUCCEEDED" | "FAILED" | "RETRYING" | "DEAD" | "CANCELLED";

export type JobDraft = { organizationId?: string; type: JobType; priority?: JobPriority; payload: Record<string, unknown>; maxAttempts?: number; availableAt?: Date };
export type JobRecord = JobDraft & { id: string; priority: JobPriority; status: JobStatus; attempts: number; maxAttempts: number; createdAt: Date; startedAt?: Date; completedAt?: Date; lastError?: string };

export function createJob(input: JobDraft, id = crypto.randomUUID()): JobRecord {
  return { ...input, id, priority: input.priority ?? "NORMAL", status: "QUEUED", attempts: 0, maxAttempts: input.maxAttempts ?? 5, availableAt: input.availableAt ?? new Date(), createdAt: new Date() };
}

export function jobRetryDelay(attempt: number, baseMs = 10_000, maxMs = 1_800_000, random = Math.random) {
  const ceiling = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1));
  return Math.floor(ceiling * (0.75 + random() * 0.25));
}

export function markJobProcessing(job: JobRecord, now = new Date()) {
  if (job.status !== "QUEUED" && job.status !== "RETRYING") throw new Error("Only queued jobs can be processed.");
  return { ...job, status: "PROCESSING" as const, attempts: job.attempts + 1, startedAt: now };
}

export function markJobSucceeded(job: JobRecord, result?: Record<string, unknown>, now = new Date()) {
  if (job.status !== "PROCESSING") throw new Error("Only processing jobs can succeed.");
  return { ...job, status: "SUCCEEDED" as const, result, completedAt: now };
}

export function markJobFailed(job: JobRecord, error: string, now = new Date()) {
  if (job.status !== "PROCESSING") throw new Error("Only processing jobs can fail.");
  const terminal = job.attempts >= job.maxAttempts;
  return { ...job, status: terminal ? "DEAD" as const : "RETRYING" as const, lastError: error, availableAt: terminal ? job.availableAt : new Date(now.getTime() + jobRetryDelay(job.attempts)), completedAt: terminal ? now : undefined };
}

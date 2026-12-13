type LogContext = {
  requestId?: string;
  organizationId?: string;
  userId?: string;
  [key: string]: unknown;
};

function write(level: "info" | "warn" | "error", message: string, context: LogContext = {}) {
  // Never serialize raw exceptions, request metadata, identifiers or payloads.
  const payload = {
    level,
    message,
    timestamp: new Date().toISOString(),
    attempts: Number.isSafeInteger(context.attempts) ? context.attempts : undefined,
    terminal: typeof context.terminal === "boolean" ? context.terminal : undefined,
    jobType:
      message === "job.failed" &&
      typeof context.jobType === "string" &&
      /^[A-Z_]{2,32}$/.test(context.jobType)
        ? context.jobType
        : undefined,
  };
  if (level === "error") console.error(JSON.stringify(payload));
  else if (level === "warn") console.warn(JSON.stringify(payload));
  else console.info(JSON.stringify(payload));
}

export const logger = {
  info: (message: string, context?: LogContext) => write("info", message, context),
  warn: (message: string, context?: LogContext) => write("warn", message, context),
  error: (message: string, context?: LogContext) => write("error", message, context),
};

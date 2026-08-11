export type AppErrorCode = "UNAUTHENTICATED" | "FORBIDDEN" | "TENANT_MISMATCH" | "VALIDATION" | "BUSINESS_RULE" | "NOT_FOUND" | "DATABASE";

export class AppError extends Error {
  constructor(public readonly code: AppErrorCode, message: string, public readonly details?: unknown) {
    super(message);
    this.name = "AppError";
  }
}

export function toPublicError(error: unknown) {
  if (error instanceof AppError) return { code: error.code, message: error.message };
  return { code: "DATABASE" as const, message: "Something went wrong. Please try again." };
}

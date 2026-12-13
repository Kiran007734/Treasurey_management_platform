export type AppErrorCode = "UNAUTHENTICATED" | "FORBIDDEN" | "TENANT_MISMATCH" | "WORKSPACE_SELECTION_REQUIRED" | "MFA_ENROLLMENT_REQUIRED" | "VALIDATION" | "BUSINESS_RULE" | "NOT_FOUND" | "CONFLICT" | "REVERIFICATION_REQUIRED" | "DATABASE";

export class AppError extends Error {
  constructor(public readonly code: AppErrorCode, message: string, public readonly details?: unknown) {
    super(message);
    this.name = "AppError";
  }
}

export function isUniqueConstraintError(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "P2002");
}

const httpStatusByCode: Record<AppErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  TENANT_MISMATCH: 403,
  WORKSPACE_SELECTION_REQUIRED: 409,
  VALIDATION: 422,
  BUSINESS_RULE: 409,
  NOT_FOUND: 404,
  CONFLICT: 409,
  REVERIFICATION_REQUIRED: 403,
  MFA_ENROLLMENT_REQUIRED: 403,
  DATABASE: 500,
};

/**
 * Keep HTTP semantics aligned with the typed domain error even when an API
 * route supplies a broad fallback status for unexpected failures.
 */
export function statusForError(error: unknown, fallback = 400) {
  return error instanceof AppError ? httpStatusByCode[error.code] : fallback;
}

export function toPublicError(error: unknown) {
  if (error instanceof AppError) return { code: error.code, message: error.message };
  if (typeof error === "object" && error !== null && "code" in error && "message" in error) {
    const code = error.code;
    const message = error.message;
    const allowedCodes: AppErrorCode[] = ["UNAUTHENTICATED", "FORBIDDEN", "TENANT_MISMATCH", "WORKSPACE_SELECTION_REQUIRED", "VALIDATION", "BUSINESS_RULE", "NOT_FOUND", "CONFLICT", "REVERIFICATION_REQUIRED", "DATABASE"];
    if (typeof code === "string" && allowedCodes.includes(code as AppErrorCode) && typeof message === "string") {
      return { code: code as AppErrorCode, message };
    }
  }
  return { code: "DATABASE" as const, message: "Something went wrong. Please try again." };
}

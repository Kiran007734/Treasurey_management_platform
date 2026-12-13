import type { NextRequest } from "next/server";
import { createAuthRequestProvider } from "@/server/auth/provider";
import { resolvePlatformAdminContext } from "@/server/auth/auth.service";
import { protectMutation } from "@/server/api/security";
import { AppError } from "@/server/errors/AppError";
import { requireStepUp } from "@/server/security/mfa";

export type PlatformPermission =
  | "platform:organizations:read"
  | "platform:organizations:manage"
  | "platform:verification:review"
  | "platform:security:manage"
  | "platform:analytics:read"
  | "platform:jobs:read"
  | "platform:users:read";

export async function requirePlatformAdmin(
  request: NextRequest,
  permission: PlatformPermission,
  options: { stepUpAction?: string } = {},
) {
  const context = await resolvePlatformAdminContext(createAuthRequestProvider());
  if (!context.permissions.includes(permission))
    throw new AppError(
      "FORBIDDEN",
      "The platform administrator grant does not include this action.",
    );
  if (options.stepUpAction) requireStepUp(context, options.stepUpAction);
  if (request.method !== "GET" && request.method !== "HEAD")
    await protectMutation(request, context.sessionId);
  return context;
}

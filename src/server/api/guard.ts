import type { NextRequest } from "next/server";
import { createClerkRequestProvider } from "@/server/auth/clerk";
import { resolveSessionContext } from "@/server/auth/auth.service";
import { authorize } from "@/server/security/authorization";
import { protectMutation } from "@/server/api/security";
import type { SessionContext } from "@/server/auth/types";
import type { RoleName } from "@/server/permissions/rbac";

export async function requireApiContext(request: NextRequest, options: { organizationId?: string; permission?: string; stepUpAction?: string; roles?: readonly RoleName[] } = {}): Promise<SessionContext> {
  const context = await resolveSessionContext(createClerkRequestProvider(), options.organizationId);
  authorize(context, { permission: options.permission, stepUpAction: options.stepUpAction, roles: options.roles });
  if (request.method !== "GET" && request.method !== "HEAD") protectMutation(request, context.sessionId, undefined);
  return context;
}

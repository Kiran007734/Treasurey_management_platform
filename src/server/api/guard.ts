import type { NextRequest } from "next/server";
import { createAuthRequestProvider } from "@/server/auth/provider";
import { resolveSessionContext } from "@/server/auth/auth.service";
import { authorize } from "@/server/security/authorization";
import { protectMutation } from "@/server/api/security";
import type { SessionContext } from "@/server/auth/types";
import type { RoleName } from "@/server/permissions/rbac";

export async function requireApiContext(
  request: NextRequest,
  options: {
    membershipId?: string;
    permission?: string;
    anyPermissions?: readonly string[];
    stepUpAction?: string;
    roles?: readonly RoleName[];
  } = {},
): Promise<SessionContext> {
  // This cookie is only a workspace selector. resolveSessionContext verifies the
  // membership against the signed-in user on every request before using it.
  const membershipId = options.membershipId ?? request.cookies.get("flow_active_membership")?.value;
  const context = await resolveSessionContext(createAuthRequestProvider(), membershipId);
  authorize(context, {
    permission: options.permission,
    anyPermissions: options.anyPermissions,
    stepUpAction: options.stepUpAction,
    roles: options.roles,
  });
  if (request.method !== "GET" && request.method !== "HEAD")
    await protectMutation(request, context.sessionId, undefined);
  return context;
}

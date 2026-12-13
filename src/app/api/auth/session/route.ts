import { NextRequest, NextResponse } from "next/server";
import { createAuthRequestProvider, requireAuthSession } from "@/server/auth/provider";
import { listUserWorkspaceOptions } from "@/server/auth/auth.service";
import { getPortalForRole, loginPortals } from "@/server/auth/portals";
import { fail, ok } from "@/server/api/response";
import { protectMutation } from "@/server/api/security";
import { AppError } from "@/server/errors/AppError";

export async function GET() {
  try {
    const access = await listUserWorkspaceOptions(createAuthRequestProvider());
    const roles = [...new Set(access.workspaces.map((workspace) => workspace.role))];
    const portals = roles
      .map((role) => getPortalForRole(role))
      .filter((portal) => portal !== undefined);
    if (access.platformAdmin) portals.unshift(loginPortals[0]);
    return ok({
      user: {
        id: access.user.id,
        email: access.user.email,
        name: access.user.name,
        avatarUrl: access.user.avatarUrl ?? undefined,
      },
      workspaces: access.workspaces,
      platformAdmin: access.platformAdmin,
      portals,
    });
  } catch (error) {
    return fail(error, 401);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = requireAuthSession(await createAuthRequestProvider().getSession());
    await protectMutation(request, session.sessionId);
    const response = NextResponse.json({ data: { cleared: true } });
    const options = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
      maxAge: 0,
    };
    response.cookies.set("flow_active_membership", "", options);
    response.cookies.set("flow_active_portal", "", options);
    return response;
  } catch (error) {
    const status =
      error instanceof AppError && error.code === "UNAUTHENTICATED"
        ? 401
        : error instanceof AppError && error.code === "FORBIDDEN"
          ? 403
          : 400;
    return fail(error, status);
  }
}

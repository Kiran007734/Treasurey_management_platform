import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAuthRequestProvider, requireAuthSession } from "@/server/auth/provider";
import { listUserWorkspaceOptions, resolvePlatformAdminContext } from "@/server/auth/auth.service";
import { getLoginPortal, loginPortals } from "@/server/auth/portals";
import { fail, ok } from "@/server/api/response";
import { protectMutation } from "@/server/api/security";
import { AppError } from "@/server/errors/AppError";

const selectionSchema = z.object({
  portal: z.enum(
    loginPortals.map((portal) => portal.slug) as [
      (typeof loginPortals)[number]["slug"],
      ...(typeof loginPortals)[number]["slug"][],
    ],
  ),
  membershipId: z.string().uuid().optional(),
});

const membershipCookie = "flow_active_membership";
const portalCookie = "flow_active_portal";

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 60 * 12,
  };
}

export async function POST(request: NextRequest) {
  const provider = createAuthRequestProvider();
  try {
    const session = requireAuthSession(await provider.getSession());
    await protectMutation(request, session.sessionId);
    const input = selectionSchema.parse(await request.json());
    const portal = getLoginPortal(input.portal);
    if (!portal) throw new AppError("VALIDATION", "Choose a valid FLOW login portal.");

    let response: NextResponse;
    if (portal.role === "PLATFORM_ADMIN") {
      await resolvePlatformAdminContext(provider);
      response = ok({ redirectTo: portal.destination, role: portal.role });
      response.cookies.set(portalCookie, portal.slug, cookieOptions());
      response.cookies.set(membershipCookie, "", { ...cookieOptions(), maxAge: 0 });
      return response;
    }

    const access = await listUserWorkspaceOptions(provider);
    const eligible = access.workspaces.filter((workspace) => workspace.role === portal.role);
    if (!eligible.length)
      throw new AppError(
        "FORBIDDEN",
        "Your account is not assigned to this role. Choose a portal that matches your workspace access.",
      );

    if (input.membershipId) {
      const selected = eligible.find((workspace) => workspace.membershipId === input.membershipId);
      if (!selected)
        throw new AppError(
          "FORBIDDEN",
          "That workspace is not assigned to your account for this role.",
        );
      response = ok({
        redirectTo: portal.destination,
        role: portal.role,
        organizationName: selected.organizationName,
      });
      response.cookies.set(membershipCookie, selected.membershipId, cookieOptions());
      response.cookies.set(portalCookie, portal.slug, cookieOptions());
      return response;
    }

    if (eligible.length > 1) return ok({ selectionRequired: true, choices: eligible });

    const selected = eligible[0];
    if (!selected)
      throw new AppError("FORBIDDEN", "No authorized workspace is available for this role.");
    response = ok({
      redirectTo: portal.destination,
      role: portal.role,
      organizationName: selected.organizationName,
    });
    response.cookies.set(membershipCookie, selected.membershipId, cookieOptions());
    response.cookies.set(portalCookie, portal.slug, cookieOptions());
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

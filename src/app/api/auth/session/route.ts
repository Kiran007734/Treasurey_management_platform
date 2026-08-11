import { createClerkRequestProvider } from "@/server/auth/clerk";
import { resolveSessionContext } from "@/server/auth/auth.service";
import { fail, ok } from "@/server/api/response";

export async function GET() {
  try {
    const context = await resolveSessionContext(createClerkRequestProvider());
    return ok({ id: context.id, email: context.email, name: context.name, organizationId: context.organizationId, membershipId: context.membershipId, role: context.role, permissions: context.permissions, mfaEnabled: context.mfaEnabled, sessionId: context.sessionId });
  } catch (error) {
    return fail(error, 401);
  }
}

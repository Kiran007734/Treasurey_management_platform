import { redirect } from "next/navigation";
import { PortalCompletion } from "@/components/flow/PortalCompletion";
import { getPortalForRole } from "@/server/auth/portals";
import { createAuthRequestProvider } from "@/server/auth/provider";
import { listUserWorkspaceOptions } from "@/server/auth/auth.service";
export default async function Page() {
  const access = await listUserWorkspaceOptions(createAuthRequestProvider());
  if (access.platformAdmin) return <PortalCompletion portalSlug="platform-admin" />;
  if (access.workspaces.length === 1) {
    const portal = getPortalForRole(access.workspaces[0].role);
    if (portal) return <PortalCompletion portalSlug={portal.slug} />;
  }
  redirect("/auth/workspaces");
}

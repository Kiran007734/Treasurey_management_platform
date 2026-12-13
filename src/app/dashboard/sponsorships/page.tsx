import { requirePage } from "@/server/auth/dashboard-access";
import { hasPermission } from "@/server/permissions/rbac";
import { LiveWorkspacePage } from "@/components/flow/workspace/LiveWorkspacePage";
export default async function SponsorshipsPage() {
  const context = await requirePage("sponsorships");
  return (
    <LiveWorkspacePage canAct={hasPermission(context, "sponsorships:manage")} kind="sponsorships" />
  );
}

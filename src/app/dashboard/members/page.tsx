import { requirePage } from "@/server/auth/dashboard-access";
import { hasPermission } from "@/server/permissions/rbac";
import { LiveWorkspacePage } from "@/components/flow/workspace/LiveWorkspacePage";
export default async function MembersPage() {
  const context = await requirePage("members");
  return <LiveWorkspacePage canAct={hasPermission(context, "members:invite")} kind="members" />;
}

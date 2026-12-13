import { requirePage } from "@/server/auth/dashboard-access";
import { hasPermission } from "@/server/permissions/rbac";
import { LiveWorkspacePage } from "@/components/flow/workspace/LiveWorkspacePage";
export default async function EventsPage() {
  const context = await requirePage("events");
  return <LiveWorkspacePage canAct={hasPermission(context, "events:manage")} kind="events" />;
}

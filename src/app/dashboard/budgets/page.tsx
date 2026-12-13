import { requirePage } from "@/server/auth/dashboard-access";
import { hasPermission } from "@/server/permissions/rbac";
import { LiveWorkspacePage } from "@/components/flow/workspace/LiveWorkspacePage";
export default async function BudgetsPage() {
  const context = await requirePage("budgets");
  return <LiveWorkspacePage canAct={hasPermission(context, "budgets:create")} kind="budgets" />;
}

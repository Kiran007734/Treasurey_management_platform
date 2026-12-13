import { requirePage } from "@/server/auth/dashboard-access";
import { hasPermission } from "@/server/permissions/rbac";
import { LiveWorkspacePage } from "@/components/flow/workspace/LiveWorkspacePage";
export default async function TransactionsPage() {
  const context = await requirePage("transactions");
  return (
    <LiveWorkspacePage canAct={hasPermission(context, "transactions:create")} kind="transactions" />
  );
}

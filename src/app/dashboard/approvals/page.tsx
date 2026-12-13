import { requirePage } from "@/server/auth/dashboard-access";
import { hasPermission } from "@/server/permissions/rbac";
import { ApprovalCenter } from "@/components/flow/workspace/ApprovalCenter";
export default async function ApprovalsPage() {
  const context = await requirePage("approvals");
  return <ApprovalCenter canAct={hasPermission(context, "transactions:approve")} />;
}

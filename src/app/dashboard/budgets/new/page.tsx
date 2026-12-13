import { requirePage } from "@/server/auth/dashboard-access";
import { CreateWorkspaceRecord } from "@/components/flow/workspace/CreateWorkspaceRecord";
export default async function NewBudgetPage() {
  await requirePage("budgets/new");
  return <CreateWorkspaceRecord kind="budget" />;
}

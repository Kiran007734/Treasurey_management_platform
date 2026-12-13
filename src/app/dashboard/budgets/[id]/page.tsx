import { requirePage } from "@/server/auth/dashboard-access";
import { LiveDetailWorkspace } from "@/components/flow/workspace/LiveDetailWorkspace";
export default async function BudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePage("budgets");
  const { id } = await params;
  return <LiveDetailWorkspace permissions={[...context.permissions]} kind="budget" id={id} />;
}

import { requirePage } from "@/server/auth/dashboard-access";
import { LiveDetailWorkspace } from "@/components/flow/workspace/LiveDetailWorkspace";
export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePage("transactions");
  const { id } = await params;
  return <LiveDetailWorkspace permissions={[...context.permissions]} kind="transaction" id={id} />;
}

import { requirePage } from "@/server/auth/dashboard-access";
import { ReimbursementsWorkspace } from "@/components/flow/workspace/ReimbursementsWorkspace";
export default async function ReimbursementsPage() {
  const context = await requirePage("reimbursements");
  return <ReimbursementsWorkspace role={context.role} />;
}

import { requirePage } from "@/server/auth/dashboard-access";
import { CreateWorkspaceRecord } from "@/components/flow/workspace/CreateWorkspaceRecord";
export default async function NewReimbursementPage() {
  await requirePage("reimbursements/new");
  return <CreateWorkspaceRecord kind="reimbursement" />;
}

import { requirePage } from "@/server/auth/dashboard-access";
import { CreateWorkspaceRecord } from "@/components/flow/workspace/CreateWorkspaceRecord";
export default async function InviteMemberPage() {
  await requirePage("members/invite");
  return <CreateWorkspaceRecord kind="member" />;
}

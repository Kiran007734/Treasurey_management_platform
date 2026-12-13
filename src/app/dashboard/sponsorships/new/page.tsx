import { requirePage } from "@/server/auth/dashboard-access";
import { CreateWorkspaceRecord } from "@/components/flow/workspace/CreateWorkspaceRecord";
export default async function NewSponsorshipPage() {
  await requirePage("sponsorships/new");
  return <CreateWorkspaceRecord kind="sponsorship" />;
}

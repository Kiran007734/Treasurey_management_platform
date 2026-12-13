import { requirePage } from "@/server/auth/dashboard-access";
import { LiveWorkspacePage } from "@/components/flow/workspace/LiveWorkspacePage";
export default async function SecurityPage() {
  await requirePage("security");
  return <LiveWorkspacePage kind="security" />;
}

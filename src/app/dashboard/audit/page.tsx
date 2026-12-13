import { requirePage } from "@/server/auth/dashboard-access";
import { LiveWorkspacePage } from "@/components/flow/workspace/LiveWorkspacePage";
export default async function AuditPage() {
  await requirePage("audit");
  return <LiveWorkspacePage kind="audit" />;
}

import { requirePage } from "@/server/auth/dashboard-access";
import { SecuritySessionsWorkspace } from "@/components/flow/workspace/SecuritySessionsWorkspace";
export default async function SecuritySessionsPage() {
  await requirePage("security/sessions");
  return <SecuritySessionsWorkspace />;
}

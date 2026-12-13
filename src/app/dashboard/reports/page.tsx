import { requirePage } from "@/server/auth/dashboard-access";

import { hasPermission } from "@/server/permissions/rbac";
import { ReportsWorkspace } from "@/components/flow/workspace/ReportsWorkspace";

export default async function ReportsPage() {
  const context = await requirePage("reports");

  return <ReportsWorkspace canExport={hasPermission(context, "reports:export")} />;
}

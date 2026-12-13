import { hasPermission } from "@/server/permissions/rbac";
import { requirePage } from "@/server/auth/dashboard-access";
import { DocumentsWorkspace } from "@/components/flow/workspace/DocumentsWorkspace";
export default async function DocumentsPage() {
  const context = await requirePage("documents");
  return <DocumentsWorkspace canUpload={hasPermission(context, "documents:upload")} />;
}

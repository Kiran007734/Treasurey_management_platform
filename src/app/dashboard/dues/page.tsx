import { requirePage } from "@/server/auth/dashboard-access";
import DuesWorkspace from "@/components/flow/workspace/DuesWorkspace";
export default async function DuesPage() {
  await requirePage("dues");
  return <DuesWorkspace />;
}

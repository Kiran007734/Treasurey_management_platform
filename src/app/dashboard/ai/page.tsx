import { requirePage } from "@/server/auth/dashboard-access";
import { AIIntelligenceWorkspace } from "@/components/flow/workspace/AIIntelligenceWorkspace";
export default async function AIPage() {
  await requirePage("ai");
  return <AIIntelligenceWorkspace />;
}

import { requirePage } from "@/server/auth/dashboard-access";
import { LiveWorkspacePage } from "@/components/flow/workspace/LiveWorkspacePage";
export default async function SettingsPage() {
  await requirePage("settings");
  return <LiveWorkspacePage kind="settings" />;
}

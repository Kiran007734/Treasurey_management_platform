import { requirePage } from "@/server/auth/dashboard-access";
import { ProfileWorkspace } from "@/components/flow/workspace/ProfileWorkspace";
import { isAuthConfigured } from "@/server/auth/config";
export default async function ProfilePage() {
  await requirePage("profile");
  return <ProfileWorkspace authConfigured={isAuthConfigured()} />;
}

import { requirePage } from "@/server/auth/dashboard-access";
import { DashboardHome } from "@/components/flow/DashboardHome";

export default async function HomePage() {
  await requirePage("");

  return <DashboardHome />;
}

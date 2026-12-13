import { requirePage } from "@/server/auth/dashboard-access";
import { LiveDetailWorkspace } from "@/components/flow/workspace/LiveDetailWorkspace";

export default async function SponsorshipPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePage("sponsorships");

  const { id } = await params;
  return <LiveDetailWorkspace permissions={[...context.permissions]} kind="sponsorship" id={id} />;
}

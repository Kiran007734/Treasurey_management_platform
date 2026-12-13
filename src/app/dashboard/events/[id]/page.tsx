import { requirePage } from "@/server/auth/dashboard-access";
import { LiveDetailWorkspace } from "@/components/flow/workspace/LiveDetailWorkspace";
export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePage("events");
  const { id } = await params;
  return <LiveDetailWorkspace permissions={[...context.permissions]} kind="event" id={id} />;
}

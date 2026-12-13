import { requirePage } from "@/server/auth/dashboard-access";
import { CreateWorkspaceRecord } from "@/components/flow/workspace/CreateWorkspaceRecord";
export default async function NewEventPage() {
  await requirePage("events/new");
  return <CreateWorkspaceRecord kind="event" />;
}

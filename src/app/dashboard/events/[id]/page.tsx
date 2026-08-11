import { DetailWorkspace } from "@/components/flow/workspace/DetailWorkspace";
export default async function EventPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <DetailWorkspace kind="event" id={id} />; }

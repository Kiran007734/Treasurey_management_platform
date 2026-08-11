import { DetailWorkspace } from "@/components/flow/workspace/DetailWorkspace";
export default async function BudgetPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <DetailWorkspace kind="budget" id={id} />; }

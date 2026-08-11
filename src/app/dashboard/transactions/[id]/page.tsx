import { DetailWorkspace } from "@/components/flow/workspace/DetailWorkspace";
export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <DetailWorkspace kind="transaction" id={id} />; }

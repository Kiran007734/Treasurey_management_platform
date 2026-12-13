import { requirePage } from "@/server/auth/dashboard-access";
import { TransactionForm } from "@/components/flow/workspace/TransactionForm";
export default async function NewTransactionPage({
  searchParams,
}: {
  searchParams: Promise<{ claim?: string }>;
}) {
  await requirePage("transactions/new");
  const { claim } = await searchParams;
  return (
    <TransactionForm
      initialClaim={typeof claim === "string" && /^[a-f0-9-]{36}$/i.test(claim) ? claim : ""}
    />
  );
}

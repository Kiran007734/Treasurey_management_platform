import { StudentAuth } from "@/components/flow/StudentAuth";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ delivery?: string; invitation?: string }>;
}) {
  const { invitation, delivery } = await searchParams;
  return (
    <StudentAuth mode="approval" deliveryFailed={delivery === "failed"} invitation={invitation} />
  );
}

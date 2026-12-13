import { StudentAuth } from "@/components/flow/StudentAuth";
import { redirect } from "next/navigation";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; delivery?: string; invitation?: string }>;
}) {
  const { token, invitation, delivery } = await searchParams;
  if (token)
    redirect("/api/auth/verify-email?token=" + encodeURIComponent(token) + "&callbackURL=/sign-in");
  return (
    <StudentAuth mode="personal" deliveryFailed={delivery === "failed"} invitation={invitation} />
  );
}

import { StudentAuth } from "@/components/flow/StudentAuth";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ invitation?: string }>;
}) {
  return <StudentAuth mode="signup" invitation={(await searchParams).invitation} />;
}

import { requirePage } from "@/server/auth/dashboard-access";

import Books from "./Books";

export default async function AccountingPage() {
  await requirePage("accounting");

  return <Books />;
}

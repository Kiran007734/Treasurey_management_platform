import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { createTransactionDraft } from "@/server/treasury/transaction.service";

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:create" });
    const draft = createTransactionDraft(context, await request.json());
    return ok({ draft, next: "SUBMIT" }, { status: 202 });
  } catch (error) {
    return fail(error, 400);
  }
}

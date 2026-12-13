import { z } from "zod";
import type { NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { ok, fail } from "@/server/api/response";
import { modes } from "@/server/accounting/return-rules";
import { recordReturn } from "@/server/accounting/posting";
const input = z
  .object({
    originalId: z.string().uuid(),
    mode: z.enum(modes),
    amount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/),
    reason: z.string().trim().min(8).max(500),
    evidence: z.string().trim().min(6).max(100),
  })
  .strict();
export async function POST(request: NextRequest) {
  try {
    const ctx = await requireApiContext(request, {
      permission: "transactions:reverse",
      stepUpAction: "transactions:reverse",
    });
    return ok(await recordReturn(ctx, input.parse(await request.json())), { status: 201 });
  } catch (e) {
    return fail(e, 400);
  }
}

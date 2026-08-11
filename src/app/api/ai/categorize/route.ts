import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { suggestCategories } from "@/server/ai/categorization.service";

const input = z.object({ description: z.string().trim().min(1).max(300), merchant: z.string().max(160).optional(), eventName: z.string().max(160).optional(), amount: z.string().optional(), historicalCategories: z.array(z.string().max(80)).max(20).optional() });

export async function POST(request: NextRequest) {
  try {
    await requireApiContext(request, { permission: "transactions:view" });
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Categorization input is invalid."), 422);
    return ok(suggestCategories(parsed.data));
  } catch (error) { return fail(error, 400); }
}

import { NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { loadRoleDashboard } from "@/server/dashboard/dashboard.service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "notifications:view" });
    return ok(await loadRoleDashboard(context), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return fail(error, 403);
  }
}

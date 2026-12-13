import { type NextRequest } from "next/server";
import { fail, ok } from "@/server/api/response";
import { authorizeWorkerHeaders } from "@/server/jobs/worker-auth.service";
import { recordWorkerHeartbeat } from "@/server/jobs/worker-heartbeat";

export async function POST(request: NextRequest) {
  try {
    if (!authorizeWorkerHeaders(request.headers))
      return fail(new Error("Worker authentication failed."), 401);
    if (!(await recordWorkerHeartbeat()))
      return fail(new Error("Worker heartbeat storage is unavailable."), 503);
    return ok({ recorded: true });
  } catch (error) {
    return fail(error, 503);
  }
}

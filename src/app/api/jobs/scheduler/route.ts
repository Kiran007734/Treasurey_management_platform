import { type NextRequest } from "next/server";
import { fail, ok } from "@/server/api/response";
import { authorizeWorkerHeaders } from "@/server/jobs/worker-auth.service";
import { enqueueDueScheduledTasks } from "@/server/jobs/scheduler-runner.service";

export async function POST(request: NextRequest) {
  try {
    if (!authorizeWorkerHeaders(request.headers)) return fail(new Error("Scheduler authentication failed."), 401);
    return ok(await enqueueDueScheduledTasks());
  } catch (error) {
    return fail(error, 503);
  }
}

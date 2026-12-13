import { type NextRequest } from "next/server";
import { z } from "zod";
import { fail, ok } from "@/server/api/response";
import { processJobBatch } from "@/server/jobs/worker.service";
import { authorizeWorkerHeaders } from "@/server/jobs/worker-auth.service";

const input = z.object({ limit: z.number().int().min(1).max(50).default(10) });

export async function POST(request: NextRequest) {
  try {
    if (!authorizeWorkerHeaders(request.headers)) return fail(new Error("Worker authentication failed."), 401);
    const body = await request.json().catch(() => ({}));
    const parsed = input.safeParse(body);
    if (!parsed.success) return fail(new Error("Worker batch input is invalid."), 422);
    const started = Date.now();
    const batch = await processJobBatch(parsed.data.limit);
    const results = batch.map(({ job }) => {
      const { id, status, type, attempts } = job as { id: string; status: string; type: string; attempts: number };
      return { id, status, type, attempts };
    });
    return ok({ results, durationMs: Date.now() - started });
  } catch (error) {
    return fail(error, 503);
  }
}

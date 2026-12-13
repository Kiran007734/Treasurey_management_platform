import { NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { fail } from "@/server/api/response";

export const dynamic = "force-dynamic";

const watchedModels = ["transaction", "budget", "event", "reimbursement", "sponsorship", "document", "notification", "membership"] as const;

async function snapshotVersion(organizationId: string, userId: string) {
  return withDb(async (db) => {
    const versions = await Promise.all(watchedModels.map(async (model) => {
      const where = model === "notification" ? { organizationId, userId } : { organizationId };
      const latest = await delegate(db, model).findFirst({ where, orderBy: { updatedAt: "desc" }, select: { id: true, updatedAt: true } }) as { id?: string; updatedAt?: Date } | null;
      return `${model}:${latest?.id ?? "-"}:${latest?.updatedAt?.getTime() ?? 0}`;
    }));
    return versions.join("|");
  });
}

export async function GET(request: NextRequest) {
  let context: Awaited<ReturnType<typeof requireApiContext>>;
  try {
    context = await requireApiContext(request, { permission: "notifications:view" });
  } catch (error) {
    return fail(error, 403);
  }
  const encoder = new TextEncoder();
  let interval: ReturnType<typeof setInterval> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  let lastVersion = "";

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emitChanges = async () => {
        if (closed) return;
        try {
          const version = await snapshotVersion(context.organizationId, context.userId);
          if (version !== lastVersion) {
            lastVersion = version;
            controller.enqueue(encoder.encode(`id: ${Date.now()}\nevent: workspace-update\ndata: ${JSON.stringify({ version, changedAt: new Date().toISOString() })}\n\n`));
          }
        } catch {
          if (!closed) controller.enqueue(encoder.encode("event: error\ndata: {\"message\":\"Workspace updates are temporarily unavailable.\"}\n\n"));
        }
      };
      await emitChanges();
      interval = setInterval(() => { void emitChanges(); }, 5_000);
      heartbeat = setInterval(() => {
        if (!closed) controller.enqueue(encoder.encode(": keep-alive\n\n"));
      }, 25_000);
    },
    cancel() {
      closed = true;
      if (interval) clearInterval(interval);
      if (heartbeat) clearInterval(heartbeat);
    },
  });
  request.signal.addEventListener("abort", () => {
    closed = true;
    if (interval) clearInterval(interval);
    if (heartbeat) clearInterval(heartbeat);
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" } });
}

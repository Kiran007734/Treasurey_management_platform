import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { fail } from "@/server/api/response";

export const dynamic = "force-dynamic";

async function unreadSnapshot(organizationId: string, userId: string) {
  const rows = await withDb((db) => delegate(db, "notification").findMany({ where: { organizationId, userId, deletedAt: null, archivedAt: null }, orderBy: { createdAt: "desc" }, take: 20 }));
  const items = rows as Array<{ id: string; readAt?: Date | null }>;
  return { items: rows, unreadCount: items.filter((item) => !item.readAt).length };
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
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = async () => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode("event: notification\ndata: " + JSON.stringify(await unreadSnapshot(context.organizationId, context.userId)) + "\n\n"));
        } catch {
          controller.enqueue(encoder.encode("event: error\ndata: {\"message\":\"Notification stream temporarily unavailable.\"}\n\n"));
        }
      };
      await emit();
      interval = setInterval(() => { void emit(); }, 15_000);
    },
    cancel() {
      closed = true;
      if (interval) clearInterval(interval);
    },
  });
  request.signal.addEventListener("abort", () => {
    closed = true;
    if (interval) clearInterval(interval);
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" } });
}

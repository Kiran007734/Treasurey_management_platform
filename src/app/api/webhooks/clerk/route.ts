import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { NextResponse, type NextRequest } from "next/server";
import { handleClerkWebhook } from "@/server/auth/webhooks";

export async function POST(request: NextRequest) {
  try {
    const event = await verifyWebhook(request);
    await handleClerkWebhook({ type: event.type as "user.created" | "user.updated" | "user.deleted" | "session.created" | "session.ended", data: event.data as unknown as Record<string, unknown> });
    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 });
  }
}

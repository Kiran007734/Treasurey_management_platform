import { logger } from "@/server/logger/logger";

export type ClerkWebhookEvent = { type: "user.created" | "user.updated" | "user.deleted" | "session.created" | "session.ended"; data: Record<string, unknown> };

export async function handleClerkWebhook(event: ClerkWebhookEvent) {
  logger.info("clerk.webhook", { eventType: event.type, clerkResourceId: event.data.id });
  // Signature verification and idempotent persistence belong at the API route boundary.
  return { accepted: true, eventType: event.type };
}

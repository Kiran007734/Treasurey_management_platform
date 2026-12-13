import "server-only";
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { createAuthEndpoint, APIError } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { getDb } from "@/server/db/client";
import { consumeRateLimitAsync } from "@/server/rate-limit/rate-limiter";
import { sendQueuedEmail } from "@/server/notifications/email-transport";
import { applicationBaseUrl } from "@/server/config/env";

const input = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("start"),
      email: z.string().trim().email().max(254).toLowerCase(),
      name: z.string().trim().min(2).max(100),
      password: z.string().min(12).max(128),
    })
    .strict(),
  z
    .object({
      action: z.literal("verify"),
      stage: z.enum(["personal", "approval"]),
      code: z.string().regex(/^\d{6}$/),
    })
    .strict(),
  z.object({ action: z.literal("resend"), stage: z.enum(["personal", "approval"]) }).strict(),
]);
const cookie = "flow_registration";
const lifetime = 5 * 60_000;
const cooldown = 60_000;
const issue = () => randomInt(1_000_000).toString().padStart(6, "0");
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const proof = (secret: string, id: string, stage: string, code: string) =>
  createHmac("sha256", secret).update(["registration", id, stage, code].join(":")).digest("hex");
const invalid = () =>
  new APIError("BAD_REQUEST", {
    message: "This code is incorrect, expired, or no longer available.",
  });
async function limit(key: string, limit: number, windowMs: number) {
  const result = await consumeRateLimitAsync(key, { name: "registration", limit, windowMs });
  if (result.unavailable)
    throw new APIError("SERVICE_UNAVAILABLE", {
      message: "Registration is temporarily unavailable.",
    });
  if (!result.allowed)
    throw new APIError("TOO_MANY_REQUESTS", { message: "Please wait before trying again." });
}
async function deliver(stage: string, email: string, code: string, approval: string) {
  const personal = stage === "personal";
  const subject = personal ? "Verify your FLOW email address" : "Approve a FLOW registration";
  const safeEmail = email.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  await sendQueuedEmail({
    queueId: randomUUID(),
    to: personal ? email : approval,
    from: process.env.RESEND_FROM_EMAIL,
    subject,
    html:
      "<p>" +
      (personal
        ? "Your FLOW registration code"
        : "Registration approval requested for " + safeEmail) +
      ":</p><p><strong>" +
      code +
      "</strong></p><p>This code expires in five minutes.</p>",
  });
}

export const registrationPlugin = {
  id: "flow-registration",
  endpoints: {
    registerMember: createAuthEndpoint(
      "/registration",
      { method: "POST", body: input },
      async (ctx) => {
        if (ctx.headers?.get("origin") !== new URL(applicationBaseUrl()).origin)
          throw new APIError("FORBIDDEN");
        const approval = z.string().email().safeParse(process.env.FLOW_REGISTRATION_APPROVAL_EMAIL);
        const orgId = process.env.FLOW_REGISTRATION_ORG_ID;
        if (!approval.success || !orgId)
          throw new APIError("SERVICE_UNAVAILABLE", { message: "Registration is not configured." });
        const db = getDb() as unknown as PrismaClient;
        const body = ctx.body;
        const secret = ctx.context.secret;
        const options = {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "strict" as const,
          path: "/api/auth/registration",
          maxAge: 1800,
        };
        if (body.action === "start") {
          await limit("start:" + digest(body.email), 4, 30 * 60_000);
          await limit("send:" + digest(body.email), 1, cooldown);
          const token = randomBytes(32).toString("hex");
          const id = digest(token);
          const code = issue();
          const now = Date.now();
          await db.pendingRegistration.deleteMany({ where: { validUntil: { lt: new Date(now) } } });
          await db.pendingRegistration.create({
            data: {
              id,
              email: body.email,
              name: body.name,
              passwordHash: await ctx.context.password.hash(body.password),
              stage: "personal",
              codeHash: proof(secret, id, "personal", code),
              sentAt: new Date(now),
              expiresAt: new Date(now + lifetime),
              validUntil: new Date(now + 1800_000),
            },
          });
          ctx.setCookie(cookie, token, options);
          try {
            await deliver("personal", body.email, code, approval.data);
          } catch {
            return ctx.json({ stage: "personal", deliveryFailed: true });
          }
          return ctx.json({ stage: "personal" });
        }
        const token = ctx.getCookie(cookie);
        if (!token || !/^[a-f0-9]{64}$/.test(token)) throw invalid();
        const id = digest(token);
        const result = await db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM pending_registrations WHERE id = ${id} FOR UPDATE`;
          const row = await tx.pendingRegistration.findUnique({ where: { id } });
          const now = Date.now();
          if (
            !row ||
            row.stage !== body.stage ||
            row.validUntil.getTime() <= now ||
            row.attempts >= 5
          )
            return;
          if (body.action === "verify") {
            if (row.expiresAt.getTime() <= now) return;
            if (
              !timingSafeEqual(
                Buffer.from(row.codeHash, "hex"),
                Buffer.from(proof(secret, id, row.stage, body.code), "hex"),
              )
            ) {
              await tx.pendingRegistration.update({
                where: { id },
                data: { attempts: { increment: 1 } },
              });
              return;
            }
            if (row.stage === "approval") {
              await tx.pendingRegistration.delete({ where: { id } });
              const org = await tx.organization.findFirst({
                where: { id: orgId, status: { in: ["ACTIVE", "APPROVED"] }, deletedAt: null },
                select: { id: true },
              });
              if (!org)
                throw new APIError("SERVICE_UNAVAILABLE", {
                  message: "Registration workspace is unavailable.",
                });
              const userId = randomUUID();
              const inserted = await tx.user.createMany({
                data: { id: userId, name: row.name, email: row.email, emailVerified: true },
                skipDuplicates: true,
              });
              if (!inserted.count) return;
              await tx.authAccount.create({
                data: {
                  userId,
                  accountId: userId,
                  providerId: "credential",
                  password: row.passwordHash,
                },
              });
              await tx.membership.create({
                data: { userId, organizationId: org.id, role: "MEMBER" },
              });
              return { kind: "activated" as const, userId };
            }
          } else if (now - row.sentAt.getTime() < cooldown) {
            throw new APIError("TOO_MANY_REQUESTS", {
              message: "Wait one minute before requesting another code.",
            });
          }
          const stage = body.action === "resend" ? row.stage : "approval";
          const code = issue();
          await limit("mail:" + stage + ":" + digest(row.email), 5, 30 * 60_000);
          if (stage === "approval") await limit("central", 120, 60 * 60_000);
          await tx.pendingRegistration.update({
            where: { id },
            data: {
              stage,
              codeHash: proof(secret, id, stage, code),
              sentAt: new Date(now),
              expiresAt: new Date(now + lifetime),
              ...(stage !== row.stage ? { attempts: 0 } : {}),
            },
          });
          return { kind: "email" as const, stage, email: row.email, code };
        });
        if (!result) throw invalid();
        if (result.kind === "activated") {
          const user = await ctx.context.internalAdapter.findUserById(result.userId);
          if (!user) throw invalid();
          const session = await ctx.context.internalAdapter.createSession(user.id, true);
          await setSessionCookie(ctx, { user, session }, true);
          ctx.setCookie(cookie, "", { ...options, maxAge: 0 });
          return ctx.json({ stage: "complete" });
        }
        try {
          await deliver(result.stage, result.email, result.code, approval.data);
        } catch {
          return ctx.json({ stage: result.stage, deliveryFailed: true });
        }
        return ctx.json({ stage: result.stage });
      },
    ),
  },
};

import "server-only";

import { APIError, createAuthMiddleware } from "better-auth/api";
import { sendQueuedEmail } from "@/server/notifications/email-transport";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { twoFactor } from "better-auth/plugins";
import { registrationPlugin } from "./registration";
import { applicationBaseUrl, betterAuthSecret } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import { enqueueEmail } from "@/server/notifications/email-queue.service";
import type { PrismaClient } from "@prisma/client";

const db = getDb() as unknown as PrismaClient;

async function queueAuthEmail(input: { user: { id: string; email: string; name: string }; url: string; title: string; body: string; template: "EMAIL_VERIFICATION" | "PASSWORD_RESET" }) {
  await enqueueEmail({
    userId: input.user.id,
    email: input.user.email,
    template: input.template,
    payload: { organizationName: "FLOW Treasury", recipientName: input.user.name, title: input.title, body: input.body, actionUrl: input.url },
    priority: "HIGH",
  });
}

const mailboxEnabled = process.env.FLOW_ENVIRONMENT === "local" &&
  applicationBaseUrl() === "http://localhost:3000" && process.env.FLOW_EMAIL_TRANSPORT === "local-smtp";
const fixtureEmails = new Set(mailboxEnabled ? process.env.FLOW_MAILBOX_FIXTURES?.split(",").filter(Boolean) : []);
const denyMailbox = () => new APIError("FORBIDDEN",{message:"Mailbox verification requires a pending local test sign-in."});

export const auth = betterAuth({
  hooks: {before:createAuthMiddleware(async ctx=>{
    if(ctx.path === "/two-factor/enable" && ctx.body?.method === "otp") throw denyMailbox();
    if(!["/two-factor/send-otp","/two-factor/verify-otp"].includes(ctx.path)) return;
    if(!fixtureEmails.size || ctx.getCookie(ctx.context.authCookies.sessionToken.name)) throw denyMailbox();
    const cookie = ctx.context.createAuthCookie("two_factor");
    const key = await ctx.getSignedCookie(cookie.name,ctx.context.secret);
    const pending = key && await ctx.context.internalAdapter.findVerificationValue(key);
    if(!pending || pending.expiresAt <= new Date()) throw denyMailbox();
    const user = await ctx.context.internalAdapter.findUserById(pending.value);
    if(!user || !fixtureEmails.has(user.email)) throw denyMailbox();
  })},
  appName: "FLOW Treasury",
  baseURL: applicationBaseUrl(),
  basePath: "/api/auth",
  secret: betterAuthSecret(),
  database: prismaAdapter(db, { provider: "postgresql" }),
  trustedOrigins: [applicationBaseUrl()],
  advanced: {
    database: { generateId: "uuid" },
    useSecureCookies: process.env.NODE_ENV === "production",
    disableCSRFCheck: false,
    disableOriginCheck: false,
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 20,
    customRules: {
      "/sign-in/email": { window: 60, max: 8 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 5 },
    },
  },
  user: {
    modelName: "user",
    fields: { image: "avatarUrl" },
    changeEmail: { enabled: true },
    deleteUser: { enabled: false },
  },
  session: {
    modelName: "authSession",
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    storeSessionInDatabase: true,
  },
  account: { modelName: "authAccount" },
  verification: { modelName: "authVerification" },
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await queueAuthEmail({ user, url, template: "PASSWORD_RESET", title: "Reset your FLOW password", body: "Use this secure link to choose a new FLOW password. If you did not request this, you can ignore this email." });
    },
  },
  emailVerification: {
    sendOnSignUp: false,
    sendOnSignIn: true,
    autoSignInAfterVerification: false,
    sendVerificationEmail: async ({ user, url }) => {
      await queueAuthEmail({ user, url, template: "EMAIL_VERIFICATION", title: "Verify your FLOW email", body: "Verify your primary email address before signing in to FLOW Treasury." });
    },
  },
  plugins: [registrationPlugin, twoFactor({ twoFactorTable: "authTwoFactor", issuer: "FLOW Treasury", ...(fixtureEmails.size ? {otpOptions:{
    period:5, storeOTP:"hashed" as const, allowedAttempts:5,
    async sendOTP({user,otp}:{user:{email:string};otp:string}){
      if(!fixtureEmails.has(user.email)) throw denyMailbox();
      await sendQueuedEmail({queueId:crypto.randomUUID(),to:user.email,subject:"Your FLOW test sign-in code",html:"<h1>Verify your FLOW sign-in</h1><p><strong>"+otp+"</strong></p><p>This code expires in five minutes.</p>"});
    }
  }}:{}) })],
});

export type BetterAuth = typeof auth;

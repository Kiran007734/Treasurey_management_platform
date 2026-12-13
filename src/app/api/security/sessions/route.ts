import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAuthRequestProvider, requireAuthSession } from "@/server/auth/provider";
import { getDb, withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { AppError } from "@/server/errors/AppError";
import { protectMutation } from "@/server/api/security";
import { rateLimitRules } from "@/server/rate-limit/rate-limiter";

const revokeInput = z.object({ sessionId: z.string().trim().min(1).max(200) });

function failure(error: unknown) {
  if (error instanceof AppError && error.code === "UNAUTHENTICATED")
    return NextResponse.json(
      { error: { message: "A verified sign-in session is required." } },
      { status: 401 },
    );
  if (error instanceof AppError && error.code === "FORBIDDEN")
    return NextResponse.json(
      { error: { message: "This session cannot be changed." } },
      { status: 403 },
    );
  return NextResponse.json(
    { error: { message: "Session management is temporarily unavailable." } },
    { status: 503 },
  );
}

export async function GET() {
  try {
    const session = requireAuthSession(await createAuthRequestProvider().getSession());
    const rows = (await delegate(getDb(), "authSession").findMany({
      where: { userId: session.userId, expiresAt: { gt: new Date() } },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      take: 100,
    })) as Array<{
      id: string;
      expiresAt: Date;
      createdAt: Date;
      updatedAt: Date;
      userAgent?: string | null;
      ipAddress?: string | null;
    }>;
    const sessions = rows.map((row) => ({
      id: row.id,
      device: row.userAgent ? "Browser session" : "Device details unavailable",
      location: "Location unavailable",
      mobile: /mobile/i.test(row.userAgent ?? ""),
      current: row.id === session.sessionId,
      lastActiveAt: row.updatedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    }));
    return NextResponse.json({ data: { sessions } }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = requireAuthSession(await createAuthRequestProvider().getSession());
    await protectMutation(request, session.sessionId, rateLimitRules.mfa);
    const parsed = revokeInput.safeParse(await request.json());
    if (!parsed.success)
      return NextResponse.json(
        { error: { message: "Session details are invalid." } },
        { status: 422 },
      );
    if (parsed.data.sessionId === session.sessionId)
      return NextResponse.json(
        { error: { message: "The current session cannot be revoked from this screen." } },
        { status: 409 },
      );
    const sessions = delegate(getDb(), "authSession");
    const target = (await sessions.findUnique({
      where: { id: parsed.data.sessionId },
      select: { id: true, userId: true, expiresAt: true },
    })) as { id: string; userId: string; expiresAt: Date } | null;
    if (!target || target.userId !== session.userId)
      return NextResponse.json(
        { error: { message: "The requested session is unavailable." } },
        { status: 404 },
      );
    if (target.expiresAt <= new Date())
      return NextResponse.json({
        data: { sessionId: target.id, revoked: true, alreadyInactive: true },
      });
    await withDbTransaction(async db=>{
      const revoked=await delegate(db,"authSession").deleteMany!({where:{id:target.id,userId:session.userId}});
      if(revoked.count===1)await delegate(db,"securityEvent").create({data:{userId:session.userId,eventType:"SIGN_OUT",device:"Remote session revocation"}});
    });
    return NextResponse.json({ data: { sessionId: target.id, revoked: true } });
  } catch (error) {
    return failure(error);
  }
}

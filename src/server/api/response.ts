import { NextResponse } from "next/server";
import { toPublicError } from "@/server/errors/AppError";

export function ok<T>(data: T, init?: ResponseInit) { return NextResponse.json({ data }, init); }
export function fail(error: unknown, status = 400) { return NextResponse.json({ error: toPublicError(error) }, { status }); }

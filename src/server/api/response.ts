import { recordFailure } from "@/server/monitoring/signals";
import { NextResponse } from "next/server";
import { statusForError, toPublicError } from "@/server/errors/AppError";

export function ok<T>(data: T, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  if (!headers.has("content-type")) headers.set("content-type", "application/json");
  // Minor-unit financial totals may exceed the range of safe JSON numbers.
  const body = JSON.stringify({ data }, (_key, value) => typeof value === "bigint" ? value.toString() : value);
  return new NextResponse(body, { ...init, headers });
}
export function fail(error: unknown, status = 400) {
  if (typeof error === "object" && error !== null && "code" in error && error.code === "REVERIFICATION_REQUIRED") return NextResponse.json({ error: { code: "REVERIFICATION_REQUIRED", message: "Multi-factor verification is required." } }, { status: 403 });
  const code=statusForError(error,status);
  if(code>=500) recordFailure("application");
  return NextResponse.json({ error: toPublicError(error) }, { status: code });
}

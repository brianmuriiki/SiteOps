import { NextResponse } from "next/server";
import {
  createSession,
  hasAdminUser,
  setSessionCookie,
  verifyPasswordAsync,
  verifySameOrigin,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { checkRateLimit, clearRateLimit, getClientIp } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";

export const runtime = "nodejs";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export async function POST(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request);
  const ipLimit = checkRateLimit(`login:ip:${ip}`, 15, LOGIN_WINDOW_MS);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait and try again." },
      { status: 429, headers: { "Retry-After": String(ipLimit.retryAfterSec) } }
    );
  }

  if (!hasAdminUser()) {
    return NextResponse.json(
      { error: "No admin account configured yet." },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Username and password are required" },
      { status: 400 }
    );
  }

  const acctKey = `login:acct:${ip}:${parsed.data.username.toLowerCase()}`;
  const acctLimit = checkRateLimit(acctKey, 6, LOGIN_WINDOW_MS);
  if (!acctLimit.allowed) {
    return NextResponse.json(
      { error: "Account temporarily throttled due to failed attempts." },
      { status: 429, headers: { "Retry-After": String(acctLimit.retryAfterSec) } }
    );
  }

  const db = getDb();
  const user = db
    .prepare(
      "SELECT id, username, password_hash FROM admin_users WHERE LOWER(username) = LOWER(?)"
    )
    .get(parsed.data.username) as
    | { id: number; username: string; password_hash: string }
    | undefined;

  const ok = user
    ? await verifyPasswordAsync(parsed.data.password, user.password_hash)
    : false;
  if (!user || !ok) {
    return NextResponse.json(
      { error: "Invalid username or password" },
      { status: 401 }
    );
  }

  clearRateLimit(acctKey);
  const { token, expiresAt } = createSession(user.id);
  const response = NextResponse.json({
    ok: true,
    user: { id: user.id, username: user.username },
  });
  setSessionCookie(response, token, expiresAt, request);
  return response;
}

import { NextResponse } from "next/server";
import {
  createSession,
  hasAdminUser,
  setSessionCookie,
  verifyPasswordAsync,
  verifySameOrigin,
} from "@/lib/auth";
import { dbGet } from "@/lib/db";
import { checkRateLimit, clearRateLimit, getClientIp } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";

export const runtime = "nodejs";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;

// The per-IP limits below rely on X-Forwarded-For, which clients can forge. This cap
// ignores the IP, so rotating that header cannot buy unlimited password guesses.
const GLOBAL_LOGIN_KEY = "login:global";
const GLOBAL_LOGIN_MAX = 30;

// Verified when the username is unknown, so response time doesn't reveal which exist.
const DUMMY_PASSWORD_HASH = `${"0".repeat(32)}:${"0".repeat(128)}`;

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

  if (!(await hasAdminUser())) {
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

  const globalLimit = checkRateLimit(
    GLOBAL_LOGIN_KEY,
    GLOBAL_LOGIN_MAX,
    LOGIN_WINDOW_MS
  );
  if (!globalLimit.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait and try again." },
      { status: 429, headers: { "Retry-After": String(globalLimit.retryAfterSec) } }
    );
  }

  const user = await dbGet(
    "SELECT id, username, password_hash FROM admin_users WHERE LOWER(username) = LOWER(?)",
    [parsed.data.username]
  );

  const ok = await verifyPasswordAsync(
    parsed.data.password,
    user ? String(user.password_hash) : DUMMY_PASSWORD_HASH
  );
  if (!user || !ok) {
    return NextResponse.json(
      { error: "Invalid username or password" },
      { status: 401 }
    );
  }

  const userId = Number(user.id);
  const username = String(user.username);
  clearRateLimit(acctKey);
  clearRateLimit(GLOBAL_LOGIN_KEY);
  const { token, expiresAt } = await createSession(userId);
  const response = NextResponse.json({
    ok: true,
    user: { id: userId, username },
  });
  setSessionCookie(response, token, expiresAt, request);
  return response;
}

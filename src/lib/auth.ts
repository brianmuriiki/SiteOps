import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { dbGet, dbRun } from "./db";

export const SESSION_COOKIE_NAME = "siteops_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

export interface AuthUser {
  id: number;
  username: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function hashPasswordAsync(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString("hex");
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) return reject(err);
      resolve(`${salt}:${derived.toString("hex")}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(keyHex, "hex");
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export function verifyPasswordAsync(
  password: string,
  storedHash: string
): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(":");
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) return resolve(false);
    let stored: Buffer;
    try {
      stored = Buffer.from(keyHex, "hex");
    } catch {
      return resolve(false);
    }
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err || derived.length !== stored.length) return resolve(false);
      resolve(crypto.timingSafeEqual(derived, stored));
    });
  });
}

export function verifySameOrigin(request: Request): NextResponse | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return null;
  }
  const origin = request.headers.get("origin");
  if (!origin) return null; // Non-browser clients (curl/API scripts) omit Origin
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return NextResponse.json({ error: "Invalid Origin header" }, { status: 403 });
  }
  const trustProxy =
    process.env.SITEOPS_TRUST_PROXY === "true" ||
    Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
  const forwardedHost = trustProxy
    ? request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()
    : null;
  const host = (forwardedHost || request.headers.get("host") || "").toLowerCase();
  if (!host || originHost !== host) {
    return NextResponse.json(
      { error: "Cross-origin request rejected" },
      { status: 403 }
    );
  }
  return null;
}

function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function hasAdminUser(): Promise<boolean> {
  const row = await dbGet("SELECT COUNT(*) as count FROM admin_users");
  return Number(row?.count ?? 0) > 0;
}

export async function createSession(
  userId: number
): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  // Clean expired sessions opportunistically
  await dbRun("DELETE FROM sessions WHERE expires_at <= ?", [now.toISOString()]);

  await dbRun(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    [tokenHash, userId, expiresAt.toISOString(), now.toISOString()]
  );

  return { token, expiresAt };
}

export async function deleteSessionByToken(
  token: string | undefined
): Promise<void> {
  if (!token) return;
  await dbRun("DELETE FROM sessions WHERE token_hash = ?", [
    hashSessionToken(token),
  ]);
}

export async function deleteAllSessionsForUser(userId: number): Promise<void> {
  await dbRun("DELETE FROM sessions WHERE user_id = ?", [userId]);
}

export async function getUserBySessionToken(
  token: string | undefined
): Promise<AuthUser | null> {
  if (!token) return null;
  const nowIso = new Date().toISOString();
  const row = await dbGet(
    `SELECT u.id, u.username, s.expires_at
     FROM sessions s
     JOIN admin_users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [hashSessionToken(token)]
  );
  if (!row) return null;
  if (String(row.expires_at) <= nowIso) {
    await dbRun("DELETE FROM sessions WHERE token_hash = ?", [
      hashSessionToken(token),
    ]);
    return null;
  }
  return { id: Number(row.id), username: String(row.username) };
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return await getUserBySessionToken(token);
}

export async function requireApiAuth(
  request?: Request
): Promise<
  { user: AuthUser; error: null } | { user: null; error: NextResponse }
> {
  if (request) {
    const csrfError = verifySameOrigin(request);
    if (csrfError) return { user: null, error: csrfError };
  }
  const user = await getCurrentUser();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json(
        { error: "Your session has expired. Sign in again in another tab, then retry." },
        { status: 401 }
      ),
    };
  }
  return { user, error: null };
}

export function shouldUseSecureCookie(request: Request): boolean {
  if (process.env.SITEOPS_COOKIE_SECURE === "true") return true;
  if (process.env.SITEOPS_COOKIE_SECURE === "false") return false;
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim() === "https";
  }
  return request.url.startsWith("https://");
}

export function setSessionCookie(
  response: NextResponse,
  token: string,
  expiresAt: Date,
  request: Request
): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    secure: shouldUseSecureCookie(request),
  });
}

export function clearSessionCookie(response: NextResponse, request: Request): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: shouldUseSecureCookie(request),
  });
}

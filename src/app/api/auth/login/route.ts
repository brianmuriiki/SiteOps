import { NextResponse } from "next/server";
import {
  createSession,
  hasAdminUser,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { loginSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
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

  const db = getDb();
  const user = db
    .prepare(
      "SELECT id, username, password_hash FROM admin_users WHERE LOWER(username) = LOWER(?)"
    )
    .get(parsed.data.username) as
    | { id: number; username: string; password_hash: string }
    | undefined;

  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return NextResponse.json(
      { error: "Invalid username or password" },
      { status: 401 }
    );
  }

  const { token, expiresAt } = createSession(user.id);
  const response = NextResponse.json({
    ok: true,
    user: { id: user.id, username: user.username },
  });
  setSessionCookie(response, token, expiresAt, request);
  return response;
}

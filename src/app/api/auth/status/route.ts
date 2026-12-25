import { NextResponse } from "next/server";
import { getCurrentUser, hasAdminUser } from "@/lib/auth";
import { isEphemeralStorage } from "@/lib/paths";
import { syncScheduler } from "@/lib/scheduler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  syncScheduler();
  const initialized = hasAdminUser();
  const user = initialized ? await getCurrentUser() : null;
  return NextResponse.json(
    {
      initialized,
      authenticated: Boolean(user),
      user,
      ephemeralStorage: isEphemeralStorage(),
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}

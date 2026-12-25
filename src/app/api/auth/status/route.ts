import { NextResponse } from "next/server";
import { getCurrentUser, hasAdminUser } from "@/lib/auth";
import { isEphemeralStorage, isRemoteDatabase } from "@/lib/paths";
import { syncScheduler } from "@/lib/scheduler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  void syncScheduler();
  const initialized = await hasAdminUser();
  const user = initialized ? await getCurrentUser() : null;
  return NextResponse.json(
    {
      initialized,
      authenticated: Boolean(user),
      user,
      ephemeralStorage: isEphemeralStorage(),
      remoteDatabase: isRemoteDatabase(),
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}

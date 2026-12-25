import { redirect } from "next/navigation";
import { getCurrentUser, hasAdminUser } from "@/lib/auth";
import { isEphemeralStorage } from "@/lib/paths";
import { SetupClient } from "@/components/SetupClient";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (await hasAdminUser()) {
    const user = await getCurrentUser();
    redirect(user ? "/" : "/login");
  }
  return <SetupClient ephemeralWarning={isEphemeralStorage()} />;
}

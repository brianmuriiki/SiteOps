import { redirect } from "next/navigation";
import { getCurrentUser, hasAdminUser } from "@/lib/auth";
import { SetupClient } from "@/components/SetupClient";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (hasAdminUser()) {
    const user = await getCurrentUser();
    redirect(user ? "/" : "/login");
  }
  return <SetupClient />;
}

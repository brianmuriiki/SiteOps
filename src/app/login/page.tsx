import { redirect } from "next/navigation";
import { getCurrentUser, hasAdminUser } from "@/lib/auth";
import { LoginClient } from "@/components/LoginClient";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (!hasAdminUser()) {
    redirect("/setup");
  }
  const user = await getCurrentUser();
  if (user) {
    redirect("/");
  }
  return <LoginClient />;
}

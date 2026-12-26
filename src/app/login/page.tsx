import { redirect } from "next/navigation";
import { getCurrentUser, hasAdminUser } from "@/lib/auth";
import { isEphemeralStorage } from "@/lib/paths";
import { LoginClient } from "@/components/LoginClient";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ expired?: string }>;
}) {
  if (!(await hasAdminUser())) {
    redirect("/setup");
  }
  const user = await getCurrentUser();
  if (user) {
    redirect("/");
  }
  const { expired } = await searchParams;
  return (
    <LoginClient
      ephemeralWarning={isEphemeralStorage()}
      sessionExpired={expired === "1"}
    />
  );
}

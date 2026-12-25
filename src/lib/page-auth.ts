import { redirect } from "next/navigation";
import { getCurrentUser, hasAdminUser, type AuthUser } from "./auth";
import { syncScheduler } from "./scheduler";

export async function requirePageAuth(): Promise<AuthUser> {
  void syncScheduler();
  if (!(await hasAdminUser())) {
    redirect("/setup");
  }
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

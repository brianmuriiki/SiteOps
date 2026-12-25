import { requirePageAuth } from "@/lib/page-auth";
import { SettingsClient } from "@/components/SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requirePageAuth();
  return <SettingsClient username={user.username} />;
}

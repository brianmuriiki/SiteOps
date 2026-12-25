import { requirePageAuth } from "@/lib/page-auth";
import { MonitoringClient } from "@/components/MonitoringClient";

export const dynamic = "force-dynamic";

export default async function MonitoringPage() {
  const user = await requirePageAuth();
  return <MonitoringClient username={user.username} />;
}

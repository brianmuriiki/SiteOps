import { requirePageAuth } from "@/lib/page-auth";
import { OverviewClient } from "@/components/OverviewClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await requirePageAuth();
  return <OverviewClient username={user.username} />;
}

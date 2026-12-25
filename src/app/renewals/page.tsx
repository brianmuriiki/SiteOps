import { requirePageAuth } from "@/lib/page-auth";
import { RenewalsClient } from "@/components/RenewalsClient";

export const dynamic = "force-dynamic";

export default async function RenewalsPage() {
  const user = await requirePageAuth();
  return <RenewalsClient username={user.username} />;
}

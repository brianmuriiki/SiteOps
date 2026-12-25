import { requirePageAuth } from "@/lib/page-auth";
import { AiAssistantClient } from "@/components/AiAssistantClient";

export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const user = await requirePageAuth();
  return <AiAssistantClient username={user.username} />;
}

import { requirePageAuth } from "@/lib/page-auth";
import { ProjectsClient } from "@/components/ProjectsClient";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const user = await requirePageAuth();
  return <ProjectsClient username={user.username} />;
}

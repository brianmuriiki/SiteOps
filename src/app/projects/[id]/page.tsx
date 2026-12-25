import { notFound } from "next/navigation";
import { requirePageAuth } from "@/lib/page-auth";
import { ProjectDetailClient } from "@/components/ProjectDetailClient";

export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePageAuth();
  const { id } = await params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    notFound();
  }
  return <ProjectDetailClient projectId={numericId} username={user.username} />;
}

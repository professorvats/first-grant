import { Workspace } from "@/components/Workspace";
import { getGuide, listProviders } from "@/lib/store";
import { validGuideId, workspaceLocation } from "@/lib/workspace-location";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const key of ["view","guide"]) {
    const value = params[key];
    if (typeof value === "string") query.set(key, value);
  }
  const {view, guideId} = workspaceLocation(query);
  const [providers, guide] = await Promise.all([listProviders(), guideId && validGuideId(guideId) ? getGuide(guideId) : null]);
  return <Workspace providers={providers} initialGuide={guide} initialGuideId={guideId ?? undefined} initialView={view} />;
}

import { Workspace } from "../src/components/Workspace";
import type { Guide, ProviderResult } from "../src/lib/types";
import type { WorkspaceView } from "../src/lib/workspace-location";

export interface PageData {
  providers: ProviderResult[];
  guide: Guide | null;
  guideId?: string;
  view: WorkspaceView;
}

export function Page({ data }: { data: PageData }) {
  return <Workspace providers={data.providers} initialGuide={data.guide} initialGuideId={data.guideId} initialView={data.view} />;
}

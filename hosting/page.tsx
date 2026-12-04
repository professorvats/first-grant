import { HomeContent } from "../src/components/HomeContent";
import { GuideView } from "../src/components/GuideView";
import { PageChrome } from "../src/components/PageChrome";
import NotFound from "../src/app/not-found";
import type { Guide, ProviderResult } from "../src/lib/types";

export type PageData =
  | { page: "home"; providers: ProviderResult[] }
  | { page: "guide"; guide: Guide; scenarios: ProviderResult["scenarios"] }
  | { page: "missing" };

export function Page({ data }: { data: PageData }) {
  return <PageChrome>
    {data.page === "home" && <HomeContent providers={data.providers} />}
    {data.page === "guide" && <GuideView key={data.guide.versionId} guide={data.guide} scenarios={data.scenarios} />}
    {data.page === "missing" && <NotFound />}
  </PageChrome>;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideView } from "@/components/GuideView";
import { getGuide, listProviders } from "@/lib/store";

export const dynamic = "force-dynamic";
type PageProps = { params: Promise<{ versionId: string }> };

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const guide = await getGuide((await params).versionId);
  return {
    title: guide ? guide.provider + " OAuth guide" : "Guide unavailable",
  };
}

export default async function GuidePage({ params }: PageProps) {
  const { versionId } = await params;
  const guide = await getGuide(versionId);
  if (!guide) notFound();
  const providers = await listProviders();
  const variants =
    providers.find((provider) => provider.slug === guide.slug)?.scenarios || [];
  return <GuideView key={guide.versionId} guide={guide} scenarios={variants} />;
}

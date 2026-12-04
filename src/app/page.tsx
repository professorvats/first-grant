import { HomeContent } from "@/components/HomeContent";
import { listProviders } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Home() {
  const providers = await listProviders();
  return <HomeContent providers={providers} />;
}

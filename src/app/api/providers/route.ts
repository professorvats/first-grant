import { listProviders } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim() || "";
  if (query.length > 300) return Response.json({ error: "Use a shorter provider name or website." }, { status: 400 });
  return Response.json({ providers: await listProviders(query) }, { headers: { "Cache-Control": "no-store" } });
}

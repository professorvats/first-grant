import { matchSavedGuide } from "@/lib/catalog";
import { workspaceHref } from "@/lib/workspace-location";
import { checkedGuide } from "@/lib/checked-guide";
import { savedDirectoryProvider } from "@/lib/directory-search";
import { researchGuide, ProviderIdentityError } from "@/lib/research";
import { readResearchInput } from "@/lib/research-request";
import { listProviders, saveGuides } from "@/lib/store";
import type { Guide, ResearchEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const headers = { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" };
type Quota = { active: number; hour: number; runs: number };
const state = globalThis as typeof globalThis & { firstGrantQuota?: Quota };
function quota(): Quota {
  const q = state.firstGrantQuota ??= { active: 0, hour: 0, runs: 0 };
  const hour = Math.floor(Date.now() / 3600000);
  if (q.hour !== hour) { q.hour = hour; q.runs = 0; }
  return q;
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 4096) {
    return Response.json({ error: "Submit only the provider name or website." }, { status: 413 });
  }
  const origin = request.headers.get("origin");
  const originHost = origin && URL.canParse(origin) ? new URL(origin).host : "";
  if (origin && origin !== process.env.PUBLIC_ORIGIN &&
    (!originHost || (new URL(request.url).host !== originHost && originHost !== request.headers.get("x-forwarded-host")))) {
    return Response.json({ error: "Start the lookup from First Grant." }, { status: 403 });
  }
  let input: Awaited<ReturnType<typeof readResearchInput>>;
  try {
    input = await readResearchInput(request);
  } catch (e) {
    return Response.json({ error: e instanceof SyntaxError ? "Send a valid provider lookup." : (e as Error).message }, { status: 400 });
  }
  const providers = await listProviders();
  const matched = input.toolkit ? savedDirectoryProvider(input.toolkit, providers) : undefined;
  const savedId = input.toolkit
    ? (input.scenarioId ? matched?.scenarios.find(s => s.id === input.scenarioId) : matched?.scenarios[0])?.versionId
    : matchSavedGuide(providers, input.query, input.scenarioId);
  const completed = (versionId: string, message: string): ResearchEvent => ({
    type: "complete", message, versionId,
    shareUrl: new URL(workspaceHref("guide", versionId), request.url).href,
  });
  const cached = !input.refresh && savedId;
  if (cached) return new Response(JSON.stringify(completed(cached, "Opened the saved guide.")) + "\n", { headers });
  let scenario = "A server-side web app connecting external users' accounts";
  if (input.scenarioId) {
    const known = (matched ? [matched] : providers).flatMap(p => p.scenarios).find(s => s.versionId === savedId);
    if (!known && !(input.refresh && !input.toolkit && input.scenarioId === "external-web")) return Response.json({ error: "Choose an available setup option or research the app without one." }, { status: 400 });
    if (known) scenario = known.label;
  }
  const q = quota();
  if (q.active >= 3 || q.runs >= Number(process.env.RESEARCH_HOURLY_LIMIT || 36)) {
    return Response.json({ error: "Research capacity is full. Open a saved guide or try again later." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  q.runs++;
  q.active++;
  const encoder = new TextEncoder();
  const abort = new AbortController();
  const aborted = () => abort.abort();
  if (request.signal.aborted) abort.abort();
  request.signal.addEventListener("abort", aborted, { once: true });
  const deadline = setTimeout(() => abort.abort(), 150000);
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ResearchEvent) => {
        if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      try {
        send({ type: "progress", message: "Starting live provider research." });
        const alternatives: Guide[] = [];
        const researched = await researchGuide(input.query, scenario,
          message => send({ type: "progress", message }), abort.signal, input.toolkit, alternatives);
        if (!input.toolkit && input.scenarioId) researched.scenarioId = input.scenarioId;
        const versions = [researched, ...alternatives].map(guide => checkedGuide(guide));
        const guide = versions.find(g => g.scenarioId === input.scenarioId) ?? versions[0];
        await saveGuides(versions);
        send(completed(guide.versionId, guide.status === "partial" ? "Saved findings and open questions." : "Guide ready."));
      } catch (error) {
        console.error("Research failed:", error instanceof Error ? error.name : "Error");
        send({ type: "error", message: error instanceof ProviderIdentityError ? error.message : abort.signal.aborted ? "Research timed out. Retry with the official developer documentation URL." :
          "Couldn’t finish a source-backed guide. Try again with the provider’s official developer documentation URL." });
      } finally {
        clearTimeout(deadline);
        request.signal.removeEventListener("abort", aborted);
        q.active--;
        if (!cancelled) controller.close();
      }
    },
    cancel() { cancelled = true; abort.abort(); },
  });
  return new Response(stream, { headers });
}

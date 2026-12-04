import { runBoardAgentCheck } from "@/lib/board-agent-check";
import { getGuide } from "@/lib/store";
import { validGuideId } from "@/lib/workspace-location";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

const headers = { "Cache-Control": "no-store" };

// Next and Workers may supply a non-null stream for an ordinary zero-byte POST.
async function hasPayload(request: Request): Promise<boolean> {
  if (Number(request.headers.get("content-length")) > 0) return true;
  const reader = request.body?.getReader();
  if (!reader) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        for (let chunk = 0; chunk < 8; chunk++) {
          const { value, done } = await reader.read();
          if (done) return false;
          if (value.byteLength > 0) return true;
        }
        return true;
      })(),
      new Promise<true>((resolve) => {
        timer = setTimeout(() => resolve(true), 1500);
      }),
    ]);
  } catch {
    return true;
  } finally {
    clearTimeout(timer);
    void reader.cancel().catch(() => {});
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ versionId: string }> },
) {
  const origin = request.headers.get("origin");
  const originHost = origin && URL.canParse(origin) ? new URL(origin).host : "";
  if (
    origin &&
    origin !== process.env.PUBLIC_ORIGIN &&
    (!originHost ||
      (new URL(request.url).host !== originHost &&
        originHost !== request.headers.get("x-forwarded-host")))
  ) {
    return Response.json(
      { error: "Start this check from First Grant." },
      { status: 403, headers },
    );
  }
  if (new URL(request.url).search || (await hasPayload(request))) {
    return Response.json(
      { error: "This check uses only the saved guide." },
      { status: 400, headers },
    );
  }
  const { versionId } = await params;
  const guide = validGuideId(versionId) ? await getGuide(versionId) : null;
  if (!guide)
    return Response.json(
      { error: "Guide not found." },
      { status: 404, headers },
    );
  const result = await runBoardAgentCheck(guide, request.signal);
  return Response.json({ versionId, result }, { headers });
}

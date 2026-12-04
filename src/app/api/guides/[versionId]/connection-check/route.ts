import { connectionCheckResponse } from "@/lib/composio-connection-check";
import { getGuide } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ versionId: string }> },
) {
  const { versionId } = await params;
  return connectionCheckResponse(
    request,
    versionId,
    getGuide,
    process.env.PUBLIC_ORIGIN,
  );
}

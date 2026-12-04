import { bufferConnectionResponse } from "@/lib/buffer-connection";
import { bufferAttempts, getGuide } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function POST(request: Request, {params}: {params: Promise<{versionId: string}>}) {
  const {versionId} = await params;
  return bufferConnectionResponse(request, versionId, {
    getGuide, store: bufferAttempts, publicOrigin: process.env.PUBLIC_ORIGIN,
    hostedKey: process.env.FIRST_GRANT_COMPOSIO_API_KEY,
    hostedConfig: process.env.FIRST_GRANT_BUFFER_AUTH_CONFIG_ID,
  });
}

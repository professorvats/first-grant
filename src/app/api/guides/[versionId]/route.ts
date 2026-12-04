import { getGuide } from "@/lib/store";
import { validGuideId } from "@/lib/workspace-location";

export async function GET(_request: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const {versionId} = await params;
  const guide = validGuideId(versionId) ? await getGuide(versionId) : null;
  return guide ? Response.json({ guide }) : Response.json({ error: "Guide not found." }, {status: 404});
}

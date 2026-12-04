import { permanentRedirect } from "next/navigation";
import { workspaceHref } from "@/lib/workspace-location";

// Preserve links shared by the original multi-page release.
export default async function LegacyGuide({params}: {params: Promise<{versionId: string}>}) {
  permanentRedirect(workspaceHref("guide", (await params).versionId));
}

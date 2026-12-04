import { getDirectoryEntry } from "./directory-search";
import type { Guide } from "./types";

export interface ConnectionCheckResult {
  versionId: string;
  status: "verified" | "pending" | "input" | "retry";
  message: string;
  checkedAt: string;
}

/** Only the delegated, per-user connection step can be verified by account metadata. */
export function connectionStepFor(guide: Guide) {
  if (guide.origin !== "research" || !guide.toolkitSlug) return;
  const entry = getDirectoryEntry(guide.toolkitSlug);
  if (
    !entry?.oauthMethods.some(
      (method) => method === "OAUTH1" || method === "OAUTH2",
    )
  )
    return;
  return guide.steps.find(
    (step) => step.id === "authorize" && step.owner === "Developer",
  );
}

import type { Guide } from "./types";
import type { DirectoryResearchTarget } from "./directory-types";
import { researchDirectoryGuide } from "./research/directory-guide";
import { resolveProvider, gatherDocs } from "./research/discovery";
import { collectEvidence } from "./research/evidence";
import { deriveGuide } from "./research/extractive";
import { checkRegistrationEntry } from "./research/registration-check";
import { refineGuide } from "./research/model";

export { ProviderIdentityError } from "./research/discovery";

export async function researchGuide(
  query: string,
  scenario: string,
  onProgress: (message: string) => void,
  signal?: AbortSignal,
  directoryTarget?: DirectoryResearchTarget,
): Promise<Guide> {
  const abort = signal ?? new AbortController().signal;
  const deadline = AbortSignal.timeout(85000);
  const budget = AbortSignal.any([abort, deadline]);
  const checkedAt = new Date().toISOString();
  if (directoryTarget)
    return researchDirectoryGuide(
      directoryTarget,
      scenario,
      onProgress,
      budget,
      checkedAt,
    );
  onProgress("Resolving the provider and its official documentation domain.");
  const identity = await resolveProvider(query, budget);
  onProgress(
    "Looking for registration, permissions and distribution rules on " +
      identity.site +
      ".",
  );
  const { pages, followup } = await gatherDocs(identity, onProgress, budget);
  let facts = collectEvidence(pages, checkedAt);
  if (
    !facts.some((f) => f.kind === "review") ||
    !facts.some((f) => f.kind === "wait") ||
    !facts.some((f) => f.kind === "registration")
  ) {
    onProgress(
      "Following one more set of official links for missing setup or review details.",
    );
    await followup();
    facts = collectEvidence(pages, checkedAt);
  }
  abort.throwIfAborted();
  onProgress(
    "Checking " +
      facts.length +
      " evidence passages against the retrieved pages.",
  );
  let guide = deriveGuide(identity, scenario, facts, checkedAt);
  try {
    guide = await refineGuide(guide, onProgress, budget);
  } catch {
    abort.throwIfAborted();
    onProgress(
      "The research window ended. Preserving the evidence collected so far.",
    );
  }
  abort.throwIfAborted();
  return checkRegistrationEntry(guide, pages, identity.site, budget, onProgress);
}

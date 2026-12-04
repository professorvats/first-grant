import type { Guide } from "./types";
import type { DirectoryResearchTarget } from "./directory-types";
import { researchDirectoryGuide } from "./research/directory-guide";
import { resolveProvider, gatherDocs } from "./research/discovery";
import { collectEvidence } from "./research/evidence";
import { deriveGuide } from "./research/extractive";
import { checkRegistrationEntry } from "./research/registration-check";
import { refineGuide } from "./research/model";
import { applyFirstRead, resolveFirstRead } from "./research/operation-permission";

export { ProviderIdentityError } from "./research/discovery";

export async function researchGuide(
  query: string,
  scenario: string,
  onProgress: (message: string) => void,
  signal?: AbortSignal,
  directoryTarget?: DirectoryResearchTarget,
  alternatives?: Guide[],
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
      alternatives,
    );
  onProgress("Resolving the provider and its official documentation domain.");
  const identity = await resolveProvider(query, budget);
  onProgress(
    "Looking for registration, permissions and distribution rules on " +
      identity.site +
      ".",
  );
  const { pages, followup } = await gatherDocs(identity, onProgress, budget);
  if (!identity.slug && /^https:\/\//i.test(query)) {
    const title = pages.find(p => p.url === identity.entry.href)?.title ?? "";
    const brand = title.split(/\s+[|–—-]\s+/).at(-1)?.replace(/\s+(?:developer\s+)?(?:documentation|docs|API)$/i, "").trim();
    const key = brand?.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (brand && key && key.length >= 4 && identity.site.split(".")[0].includes(key)) identity.name = brand;
  }
  let facts = collectEvidence(pages, checkedAt);
  const missing = ["registration", "consent", "exchange", "test"].filter(kind => !facts.some(f => f.kind === kind));
  if (
    !facts.some((f) => f.kind === "review") ||
    !facts.some((f) => f.kind === "wait") ||
    missing.length
  ) {
    onProgress(
      "Following one more set of official links for missing setup or review details.",
    );
    await followup(missing);
    facts = collectEvidence(pages, checkedAt);
  }
  abort.throwIfAborted();
  const read = resolveFirstRead(pages, undefined, facts.find(f => f.kind === "test")?.excerpt);
  if (read) {
    facts = [...facts.filter(f => f.kind !== "test"), { ...read.endpoint, id: "provider-first-call",
      title: read.endpoint.section, checkedAt, kind: "test" }];
    const brand = pages.find(p => p.api)?.api?.title.replace(/\s+API(?:\s+Documentation)?$/i, "").trim();
    if (!identity.slug && brand && brand.length >= 3 && identity.site.split(".")[0].includes(brand.toLowerCase()))
      identity.name = brand;
  }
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
  return checkRegistrationEntry(applyFirstRead(guide, read), pages, identity.site, budget, onProgress);
}

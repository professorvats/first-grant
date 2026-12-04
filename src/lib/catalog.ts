import { seedGuides } from "@/data/guides";
import type { Guide, ProviderResult } from "./types";

const libraryDescriptions: Record<string, string> = {
  "google-drive": "See how file access changes Google's review requirements.",
  notion: "Choose who can install your integration and when to list it.",
  linear: "Validate an OAuth app manifest before opening Linear.",
};

function forLookup(value: string): string {
  return value.toLowerCase().trim().replace(/^https?:\/\/(?:www\.)?|^www\./, "").replace(/\/$/, "");
}

export const latestSnapshots = `SELECT body FROM (SELECT body, checked_at, row_number() OVER (PARTITION BY slug, scenario_id ORDER BY checked_at DESC, version_id DESC) AS position FROM first_grant_guides) ranked WHERE position = 1 ORDER BY checked_at DESC`;

export function catalog(stored: Guide[], query = ""): ProviderResult[] {
  const groups = new Map<string, ProviderResult>();
  for (const guide of [...seedGuides, ...stored]) {
    if (guide.origin === "research" && (!guide.steps.length || !guide.sources.length)) continue;
    let group = groups.get(guide.slug);
    if (!group) {
      group = { origin: guide.origin, name: guide.provider, domain: guide.domain, slug: guide.slug,
        description: libraryDescriptions[guide.slug] || guide.summary, scenarios: [] };
      groups.set(guide.slug, group);
    }
    if (!group.scenarios.some(scenario => scenario.id === guide.scenarioId)) {
      group.scenarios.push({ id: guide.scenarioId, label: guide.scenario, versionId: guide.versionId });
    }
  }
  const needle = forLookup(query);
  return Array.from(groups.values()).filter(provider =>
    [provider.name, provider.domain, provider.slug].some(value => forLookup(value).includes(needle))
  );
}

export function matchSavedGuide(providers: ProviderResult[], query: string, scenarioId?: string): string | undefined {
  const normalized = forLookup(query);
  const candidates = providers.filter(provider =>
    [provider.name, provider.domain, provider.slug].some(value => forLookup(value) === normalized)
  );
  if (candidates.length !== 1) return undefined;
  const variants = candidates[0].scenarios;
  return scenarioId ? variants.find(s => s.id === scenarioId)?.versionId : variants[0]?.versionId;
}

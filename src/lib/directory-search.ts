import snapshot from "@/data/composio-directory.json";
import type { DirectoryResearchTarget } from "./directory-types";
import type { ProviderResult } from "./types";

export interface DirectoryHit {
  slug: string;
  name: string;
  managed: boolean;
  guideId?: string;
  matchesWebsite?: boolean;
}

function normalize(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

const entries = snapshot.entries as DirectoryResearchTarget[];
export const directoryProviderCount = entries.length;
export const directoryTotals = { total: entries.length, managed: entries.filter(entry => entry.mode === "managed").length, custom: entries.filter(entry => entry.mode === "custom").length };
const bySlug = new Map(entries.map(entry => [entry.slug, entry]));
const suggestions = ["googledrive", "notion", "linear", "github", "dropbox", "spotify", "gmail", "slack"];
const aliases: Record<string, string[]> = { gmail: ["google mail", "google gmail"] };
const searchRows = entries.map(entry => ({
  entry,
  name: normalize(entry.name),
  slug: normalize(entry.slug),
  aliases: (aliases[entry.slug] ?? []).map(normalize),
  words: entry.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).map(normalize),
}));
const websites = entries.flatMap(entry => entry.providerUrl ? [{ entry, url: new URL(entry.providerUrl) }] : []);

function matchRank(row: typeof searchRows[number], query: string) {
  const names = [row.name, row.slug, ...row.aliases];
  if (names.includes(query)) return 0;
  if (names.some(name => name.startsWith(query))) return 1;
  if (row.words.some(word => word.startsWith(query))) return 2;
  if (names.some(name => name.includes(query))) return 3;
  return Infinity;
}

function matchWebsite(term: string) {
  if (!term.includes(".")) return;
  let url: URL;
  try {
    url = new URL(term.includes("://") ? term : "https://" + term);
  } catch {
    return;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash) return;
  const host = url.hostname.replace(/^www\./, "");
  const path = url.pathname.replace(/\/$/, "");
  const matches = websites.filter(site => host === site.url.hostname.replace(/^www\./, "") &&
    (!path || path === site.url.pathname.replace(/\/$/, "")));
  return matches.length === 1 ? matches[0].entry : undefined;
}

export function directoryEntryByName(value: string) {
  if (/[/:.?@#]/.test(value)) return undefined;
  const needle = normalize(value);
  if (!needle) return undefined;
  const matches = searchRows.filter(row => matchRank(row, needle) === 0);
  return matches.length === 1 ? matches[0].entry : undefined;
}

export function getDirectoryEntry(slug: string) {
  return bySlug.get(slug);
}

/** Earlier snapshots predate toolkit IDs. Only match those by unambiguous product name or slug. */
export function savedDirectoryProvider(entry: DirectoryResearchTarget, providers: ProviderResult[]) {
  const tagged = providers.find(provider => provider.toolkitSlug === entry.slug);
  if (tagged) return tagged;
  const identities = [normalize(entry.slug), normalize(entry.name)];
  const matches = providers.filter(provider => !provider.toolkitSlug &&
    (identities.includes(normalize(provider.name)) || identities.includes(normalize(provider.slug))));
  return matches.length === 1 ? matches[0] : undefined;
}

export function searchDirectory(term: string, providers: ProviderResult[], limit = 8): DirectoryHit[] {
  const website = matchWebsite(term.trim());
  const query = normalize(term.trim());
  if (term.trim() && !query) return [];
  let found: DirectoryResearchTarget[];
  if (website) {
    found = [website];
  } else if (query) {
    found = searchRows.map(row => {
      const priority = suggestions.indexOf(row.entry.slug);
      return { entry: row.entry, rank: matchRank(row, query), priority: priority < 0 ? suggestions.length : priority };
    }).filter(row => Number.isFinite(row.rank))
      .sort((a, b) => a.rank - b.rank || a.priority - b.priority || a.entry.name.localeCompare(b.entry.name))
      .map(row => row.entry);
  } else {
    found = suggestions.flatMap(slug => bySlug.get(slug) ?? []);
  }
  return found.slice(0, limit).map(entry => ({
    slug: entry.slug,
    name: entry.name,
    managed: entry.mode === "managed",
    guideId: savedDirectoryProvider(entry, providers)?.scenarios[0]?.versionId,
    ...(website ? { matchesWebsite: true } : {}),
  }));
}

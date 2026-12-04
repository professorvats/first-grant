import { env } from "cloudflare:workers";
import { seedGuides } from "../src/data/guides";
import { catalog, latestSnapshots, matchSavedGuide } from "../src/lib/catalog";
import type { Guide, ProviderResult } from "../src/lib/types";

interface Binding {
  prepare(sql: string): {
    all<T>(): Promise<{ results: T[] }>;
    bind(...values: string[]): { first<T>(): Promise<T | null>; run(): Promise<unknown> };
  };
}

function db(): Binding {
  return (env as unknown as { DB: Binding }).DB;
}

export async function saveGuide(guide: Guide): Promise<void> {
  await db().prepare("INSERT INTO first_grant_guides(version_id, slug, scenario_id, checked_at, body) VALUES (?,?,?,?,?)")
    .bind(guide.versionId, guide.slug, guide.scenarioId, guide.checkedAt, JSON.stringify(guide)).run();
}

export async function getGuide(versionId: string): Promise<Guide | null> {
  const seed = seedGuides.find(g => g.versionId === versionId);
  if (seed) return seed;
  const row = await db().prepare("SELECT body FROM first_grant_guides WHERE version_id=?").bind(versionId).first<{ body: string }>();
  return row ? JSON.parse(row.body) as Guide : null;
}

export async function listProviders(query = ""): Promise<ProviderResult[]> {
  const { results } = await db().prepare(latestSnapshots).all<{ body: string }>();
  return catalog(results.map(row => JSON.parse(row.body) as Guide), query);
}

export async function findSavedGuide(query: string, scenarioId?: string) {
  return matchSavedGuide(await listProviders(), query, scenarioId);
}

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import { catalog, latestSnapshots, matchSavedGuide } from "./catalog";
import { getSeedGuide } from "@/data/guides";
import type { Guide, ProviderResult } from "./types";

import { attemptSchema, createAttemptStore } from "./buffer-attempt-store";

const table = "first_grant_guides";
const schema = `CREATE TABLE IF NOT EXISTS ${table} (
  version_id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  body TEXT NOT NULL
)`;

type Connections = { sqlite?: DatabaseSync; pool?: Pool; ready?: Promise<unknown> };
const runtime = globalThis as typeof globalThis & { firstGrantConnections?: Connections };

function connections() {
  return (runtime.firstGrantConnections ??= {});
}

function sqlite() {
  const state = connections();
  if (!state.sqlite) {
    const directory = process.env.FIRST_GRANT_DATA_DIR || join(process.cwd(), ".first-grant");
    mkdirSync(directory, { recursive: true });
    const db = new DatabaseSync(join(directory, "guides.sqlite"));
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec(schema);
    db.exec(attemptSchema);
    state.sqlite = db;
  }
  return state.sqlite;
}

async function postgres() {
  const state = connections();
  state.pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 4, connectionTimeoutMillis: 5000, allowExitOnIdle: true });
  state.ready ??= state.pool.query(schema + ";" + attemptSchema).catch((error: unknown) => {
    state.ready = undefined;
    throw error;
  });
  await state.ready;
  return state.pool;
}

export async function saveGuide(guide: Guide): Promise<void> {
  return saveGuides([guide]);
}

export async function saveGuides(guides: Guide[]): Promise<void> {
  const values = guides.flatMap(guide => [guide.versionId, guide.slug, guide.scenarioId, guide.checkedAt, JSON.stringify(guide)]);
  const insert = `INSERT INTO ${table} (version_id, slug, scenario_id, checked_at, body) VALUES`;
  const rows = guides.map(() => "(?,?,?,?,?)").join(",");
  if (process.env.DATABASE_URL) {
    const pool = await postgres();
    let index = 0;
    await pool.query(insert + rows.replace(/\?/g, () => "$" + ++index), values);
  } else {
    sqlite().prepare(insert + rows).run(...values);
  }
}

export async function getGuide(versionId: string): Promise<Guide | null> {
  const seed = getSeedGuide(versionId);
  if (seed) return seed;
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(versionId)) return null;
  let row: { body: string } | undefined;
  if (process.env.DATABASE_URL) {
    const pool = await postgres();
    row = (await pool.query<{ body: string }>(`SELECT body FROM ${table} WHERE version_id=$1`, [versionId])).rows[0];
  } else {
    row = sqlite().prepare(`SELECT body FROM ${table} WHERE version_id=?`).get(versionId) as typeof row;
  }
  return row ? JSON.parse(row.body) as Guide : null;
}

export async function listProviders(query = ""): Promise<ProviderResult[]> {
  const rows = process.env.DATABASE_URL
    ? (await (await postgres()).query<{ body: string }>(latestSnapshots)).rows
    : sqlite().prepare(latestSnapshots).all() as { body: string }[];
  return catalog(rows.map(row => JSON.parse(row.body) as Guide), query);
}

export async function findSavedGuide(query: string, scenarioId?: string) {
  return matchSavedGuide(await listProviders(), query, scenarioId);
}

export const bufferAttempts = createAttemptStore(async (sql, params) => {
  if (process.env.DATABASE_URL) {
    let index = 0;
    const placeholders = sql.replace(/\?/g, () => "$" + ++index);
    return (await (await postgres()).query(placeholders, params)).rows[0] ?? null;
  }
  return sqlite().prepare(sql).get(...params) ?? null;
});

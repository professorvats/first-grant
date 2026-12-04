// The DB's unique constraints arbitrate retries and daily slots across instances.
// Preserve the attempt identity even after consent expires: an old request must
// never create a second account after a dropped response.
export const attemptTable = "first_grant_buffer_attempts";
export const attemptSchema = `CREATE TABLE IF NOT EXISTS ${attemptTable} (
  attempt_key TEXT PRIMARY KEY, claim_token TEXT NOT NULL, claimed_at TEXT NOT NULL,
  hosted_slot TEXT UNIQUE, outcome TEXT
)`;

export type AttemptRow = {
  claimed_at: string;
  outcome: string | null;
};
type Parameter = string | null;
type Query = (sql: string, values: Parameter[]) => Promise<Record<string, unknown> | null>;

export function createAttemptStore(query: Query) {
  return {
    async get(key: string): Promise<AttemptRow | null> {
      const row = await query(`SELECT claimed_at, outcome FROM ${attemptTable} WHERE attempt_key=?`, [key]);
      return row ? { claimed_at: String(row.claimed_at), outcome: row.outcome as string | null } : null;
    },
    async claim(key: string, token: string, claimed: string, slot: string | null) {
      const row = await query(
        `INSERT INTO ${attemptTable} (attempt_key,claim_token,claimed_at,hosted_slot)
         VALUES (?,?,?,?) ON CONFLICT DO NOTHING RETURNING attempt_key`,
        [key, token, claimed, slot],
      );
      return Boolean(row);
    },
    // Only the current owner may release a known pre-write refusal or store the
    // final outcome. A racing retry can never release a newer owner's claim.
    async release(key: string, token: string) {
      await query(`DELETE FROM ${attemptTable} WHERE attempt_key=? AND claim_token=? AND outcome IS NULL RETURNING attempt_key`, [key, token]);
    },
    async finish(key: string, token: string, outcome: string) {
      const saved = await query(`UPDATE ${attemptTable} SET outcome=? WHERE attempt_key=? AND claim_token=? AND outcome IS NULL RETURNING attempt_key`, [outcome, key, token]);
      if (!saved) throw new Error("Attempt claim is no longer current");
    },
  };
}

export type BufferAttemptStore = ReturnType<typeof createAttemptStore>;

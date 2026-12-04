import { sqliteTable, text } from "drizzle-orm/sqlite-core";

export const guides = sqliteTable("first_grant_guides", {
  versionId: text("version_id").primaryKey(),
  slug: text("slug").notNull(),
  scenarioId: text("scenario_id").notNull(),
  checkedAt: text("checked_at").notNull(),
  body: text("body").notNull(),
});

export const bufferAttempts = sqliteTable("first_grant_buffer_attempts", {
  attemptKey: text("attempt_key").primaryKey(),
  claimToken: text("claim_token").notNull(),
  claimedAt: text("claimed_at").notNull(),
  hostedSlot: text("hosted_slot").unique(),
  outcome: text("outcome"),
});

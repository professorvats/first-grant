import { sqliteTable, text } from "drizzle-orm/sqlite-core";

export const guides = sqliteTable("first_grant_guides", {
  versionId: text("version_id").primaryKey(),
  slug: text("slug").notNull(),
  scenarioId: text("scenario_id").notNull(),
  checkedAt: text("checked_at").notNull(),
  body: text("body").notNull(),
});

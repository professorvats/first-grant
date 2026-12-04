import { defineConfig } from "drizzle-kit";
export default defineConfig({ dialect: "sqlite", schema: "./hosting/db-schema.ts", out: "./drizzle" });

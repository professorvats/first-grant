import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";

// Run the real Worker in workerd with an isolated D1 binding and the tracked migration.
const sql = (await readFile(new URL("../drizzle/0000_guide_snapshots.sql", import.meta.url), "utf8")).trim();
const testEntry = `import worker from "./site.mjs"; let migrated;
export default {async fetch(req, env, ctx) {
  await (migrated ??= env.DB.prepare(${JSON.stringify(sql)}).run());
  return worker.fetch(req, env, ctx);
}}`;
const runtime = new Miniflare({
  modules: [
    { type: "ESModule", path: "verify.mjs", contents: testEntry },
    { type: "ESModule", path: "site.mjs", contents: await readFile(new URL("../dist/server/index.js", import.meta.url), "utf8") },
  ],
  compatibilityDate: "2026-05-15",
  d1Databases: ["DB"],
});

let browser;
try {
  const base = (await runtime.ready).origin;
  const homepage = await fetch(base);
  assert.equal(homepage.status, 200);
  const html = await homepage.text();
  assert.match(html, /Which app should your/);
  assert.match(html, /id="initial-page"/);
  for (const path of html.match(/\/assets\/[\w.-]+\.(?:js|css)/g)) {
    assert.equal((await fetch(base + path)).status, 200);
  }
  const providers = await (await fetch(base + "/api/providers?q=notion")).json();
  assert.equal(providers.providers[0].name, "Notion");
  const cached = await fetch(base + "/api/research", { method: "POST", body: JSON.stringify({ query: "Notion" }) });
  assert.equal((await cached.json()).versionId, "notion-direct-v1");
  assert.equal((await fetch(base + "/g/missing-guide")).status, 404);
  assert.match(await (await fetch(base + "/g/linear-private-v1")).text(), /Prepare app configuration/);
  if (process.argv.includes("--browser")) {
    const { chromium } = await import("@playwright/test");
    browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base);
    const query = page.getByRole("combobox", { name: "Provider name or website" });
    await query.fill("Notion");
    await query.press("Enter");
    await page.waitForURL("**/g/notion-direct-v1");
    await page.locator("select#scenario").selectOption("notion-marketplace-v1");
    await page.waitForURL("**/g/notion-marketplace-v1");
    await page.goto(base + "/g/linear-private-v1");
    await page.getByRole("button", { name: "Use example details" }).click();
    await page.getByLabel("App display name").fill("Acme Linear Assistant");
    await page.getByRole("button", { name: "Validate configuration" }).click();
    await page.getByText(/Choose a name without/).waitFor();
    await page.getByLabel("App display name").fill("Acme Assistant");
    await page.getByRole("button", { name: "Validate configuration" }).click();
    const link = page.getByRole("link", { name: "Review in Linear" });
    await link.waitFor();
    assert.equal(new URL(await link.getAttribute("href")).hostname, "linear.app");
    assert.deepEqual(errors, []);
    console.log("Browser passed home search, scenario switching, invalid and corrected Linear drafts.");
  }
  if (process.argv.includes("--live")) {
    const response = await fetch(base + "/api/research", {
      method: "POST", body: JSON.stringify({ query: "https://developers.asana.com/docs/oauth" }),
    });
    const events = (await response.text()).trim().split("\n").map(s => JSON.parse(s));
    assert.ok(events.some(e => e.type === "progress"));
    const final = events.at(-1);
    assert.equal(final.type, "complete", final.message);
    const result = await (await fetch(base + "/g/" + final.versionId)).text();
    const data = JSON.parse(result.match(/id="initial-page">([\s\S]+?)<\/script>/)[1]);
    assert.ok(data.guide.sources.some(s => new URL(s.url).hostname.endsWith("asana.com")));
    console.log("Live run produced", data.guide.steps.length, "steps,", data.guide.sources.length, "sources,", data.guide.status);
  }
  console.log("Verified Sites Worker SSR, embedded assets, D1, catalog API, saved guide lookup and missing guide.");
} finally {
  await browser?.close();
  await runtime.dispose();
}

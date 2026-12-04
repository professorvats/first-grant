import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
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

const statusLabel = {todo: "To do", "in-progress": "In progress", done: "Done"};

function boardColumn(page, status) {
  return page.getByRole("region", {name: "Task board", exact: true})
    .locator('[data-task-status="' + status + '"]');
}

function cardIn(page, status, step) {
  return boardColumn(page, status).getByRole("button", {
    name: "Open " + step.title, exact: true,
  });
}

async function moveTask(page, step, target) {
  const select = page.getByRole("combobox", {name: "Move " + step.title, exact: true});
  await select.click();
  await page.getByRole("option", {name: statusLabel[target], exact: true}).click();
  await expect(cardIn(page, target, step)).toBeVisible();
}

async function checkProgress(page, completed, total) {
  const bar = page.getByRole("progressbar", {name: "Task completion", exact: true});
  await expect(bar).toHaveAttribute("aria-valuenow", String(Math.round(100 * completed / total)));
}

async function checkFreshBoard(page, steps) {
  const board = page.getByRole("region", {name: "Task board", exact: true});
  await expect(board).toBeVisible();
  const statusPicker = board.getByRole("group", {name: "Task status"});
  const usesPicker = await statusPicker.isVisible();
  for (const [status, label] of Object.entries(statusLabel)) {
    if (usesPicker) await statusPicker.getByRole("button", {name: new RegExp("^" + label)}).click();
    await expect(boardColumn(page, status)).toHaveAccessibleName(label);
    await expect(boardColumn(page, status).getByRole("button", {name: /^Open /})).toHaveCount(status === "todo" ? steps.length : 0);
  }
  if (usesPicker) await statusPicker.getByRole("button", {name: /^To do/}).click();
  await checkProgress(page, 0, steps.length);
}

async function checkTaskDetails(page, status, step) {
  await cardIn(page, status, step).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", {name: step.title, exact: true})).toBeVisible();
  await expect(sheet.getByText(step.action, {exact: true})).toBeVisible();
  await sheet.getByRole("button", {name: /I[’']m blocked/i}).click();
  await expect(sheet.getByText(step.blocker, {exact: true})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
}

async function moveFromTaskDetails(page, step, from, action, to) {
  await cardIn(page, from, step).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", {name: action, exact: true}).click();
  await expect(sheet).toBeHidden();
  await expect(cardIn(page, to, step)).toBeVisible();
}

async function sharedGuideUrl(page, base) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {origin: base});
  const share = page.getByRole("button", {name: "Share guide", exact: true});
  await share.click();
  await expect(share).toContainText("Link copied");
  const href = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(href, page.url());
  return href;
}

async function checkBoardWorkflow(page, browser, base, guide) {
  const [first, second] = guide.steps;
  assert.ok(first && second);
  await page.goto(base + "/?guide=" + guide.versionId);
  await checkFreshBoard(page, guide.steps);
  await checkTaskDetails(page, "todo", first);
  await moveTask(page, first, "in-progress");
  await checkProgress(page, 0, guide.steps.length);
  const dragSource = boardColumn(page, "in-progress").locator('[draggable="true"]')
    .filter({has: page.getByRole("button", {name: "Open " + first.title, exact: true})});
  // Use the card surface, outside its title button and status selector.
  await dragSource.dragTo(boardColumn(page, "done"), {sourcePosition: {x: 5, y: 7}});
  await expect(cardIn(page, "done", first)).toBeVisible();
  await moveTask(page, second, "in-progress");
  await checkProgress(page, 1, guide.steps.length);

  await page.reload();
  await expect(cardIn(page, "done", first)).toBeVisible();
  await expect(cardIn(page, "in-progress", second)).toBeVisible();
  await checkProgress(page, 1, guide.steps.length);

  const sharedUrl = await sharedGuideUrl(page, base);
  const recipient = await browser.newPage();
  try {
    await recipient.goto(sharedUrl);
    await expect(recipient.getByRole("heading", {name: guide.provider + " OAuth guide", exact: true})).toBeVisible();
    await checkFreshBoard(recipient, guide.steps);
  } finally { await recipient.close(); }

  // Recreate the persisted shape from the pre-board UI, including a deleted step ID.
  const key = "first-grant:checklist:" + guide.versionId;
  await page.evaluate(({key, id}) => {
    localStorage.setItem(key, JSON.stringify([id, id, "removed-step"]));
  }, {key, id: second.id});
  await page.reload();
  await expect(cardIn(page, "done", second)).toBeVisible();
  await expect(cardIn(page, "todo", first)).toBeVisible();
  await checkProgress(page, 1, guide.steps.length);
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key))
    .toEqual({version: 2, inProgress: [], done: [second.id]});

  await moveFromTaskDetails(page, first, "todo", "Start task", "in-progress");
  await moveFromTaskDetails(page, first, "in-progress", "Mark done", "done");
  await checkProgress(page, 2, guide.steps.length);
  await moveFromTaskDetails(page, first, "done", "Reopen task", "in-progress");
  await checkProgress(page, 1, guide.steps.length);

  await page.getByRole("tab", {name: "Setup details", exact: true}).click();
  await expect(page.getByRole("tabpanel", {name: "Setup details"})).toBeVisible();
  await page.getByRole("tab", {name: "Sources & evidence", exact: true}).click();
  await expect(page.getByRole("tabpanel")).toContainText(guide.sources[0].title);
  await page.getByRole("tab", {name: "Tasks", exact: true}).click();
  await expect(cardIn(page, "done", second)).toBeVisible();
}

let browser;
try {
  const base = (await runtime.ready).origin;
  const homepage = await fetch(base);
  assert.equal(homepage.status, 200);
  const html = await homepage.text();
  assert.match(html, /class="dark"/);
  assert.match(html, /data-slot="sidebar"/);
  assert.match(html, /id="initial-page"/);
  for (const path of html.match(/\/assets\/[\w.-]+\.(?:js|css)/g)) {
    assert.equal((await fetch(base + path)).status, 200);
  }
  const providers = await (await fetch(base + "/api/providers?q=notion")).json();
  assert.equal(providers.providers[0].name, "Notion");
  const cached = await fetch(base + "/api/research", { method: "POST", body: JSON.stringify({ query: "Notion" }) });
  assert.equal((await cached.json()).versionId, "notion-direct-v1");
  assert.equal((await fetch(base + "/api/guides/missing-guide")).status, 404);
  const legacy = await fetch(base + "/g/linear-private-v1", { redirect: "manual" });
  assert.equal(legacy.status, 308);
  assert.equal(legacy.headers.get("location"), base + "/?guide=linear-private-v1");
  const guideResponse = await fetch(base + "/api/guides/linear-private-v1");
  assert.equal((await guideResponse.json()).guide.provider, "Linear");
  assert.match(await (await fetch(base + "/?view=process")).text(), /The OAuth process/);
  if (process.argv.includes("--browser")) {
    browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base);
    const documentId = await page.evaluate(() => window.__firstGrantDocument = crypto.randomUUID());
    const query = page.getByRole("combobox", { name: "Search providers by name or website" });
    await query.fill("Notion");
    await query.press("Enter");
    await page.waitForURL("**/?guide=notion-direct-v1");
    await page.getByRole("combobox", { name: "Your scenario" }).click();
    await page.getByRole("option", { name: /Marketplace/i }).click();
    await page.waitForURL("**/?guide=notion-marketplace-v1");
    await page.getByRole("tab", { name: /Sources & evidence/ }).click();
    await page.goBack();
    await page.waitForURL("**/?guide=notion-direct-v1");
    await page.getByRole("link", { name: "OAuth process", exact: true }).click();
    await page.waitForURL("**/?view=process");
    await page.getByRole("tab", { name: "First connection" }).click();
    await page.getByRole("link", { name: "Linear", exact: true }).first().click();
    await page.waitForURL("**/?guide=linear-private-v1");
    assert.equal(await page.evaluate(() => window.__firstGrantDocument), documentId);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), "dark");
    await page.getByRole("tab", { name: "Configuration", exact: true }).click();
    await page.getByRole("button", { name: "Use example details" }).click();
    await page.getByLabel("App display name").fill("Acme Linear Assistant");
    await page.getByRole("button", { name: "Validate configuration" }).click();
    await page.getByText(/Choose a name without/).waitFor();
    await page.getByLabel("App display name").fill("Acme Assistant");
    await page.getByRole("button", { name: "Validate configuration" }).click();
    const link = page.getByRole("link", { name: "Review in Linear" });
    await link.waitFor();
    assert.equal(new URL(await link.getAttribute("href")).hostname, "linear.app");
    const {guide: notionGuide} = await (await fetch(base + "/api/guides/notion-direct-v1")).json();
    await checkBoardWorkflow(page, browser, base, notionGuide);
    assert.deepEqual(errors, []);
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await mobile.goto(base + "/?guide=drive-whole-v1");
    const {guide: mobileGuide} = await (await fetch(base + "/api/guides/drive-whole-v1")).json();
    await checkFreshBoard(mobile, mobileGuide.steps);
    assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Mobile task board overflows viewport");
    await moveTask(mobile, mobileGuide.steps[0], "in-progress");
    await checkTaskDetails(mobile, "in-progress", mobileGuide.steps[0]);
    await mobile.getByRole("button", { name: "Open navigation" }).click();
    const sheet = mobile.getByRole("dialog");
    await sheet.getByRole("link", { name: "OAuth process", exact: true }).click();
    await mobile.waitForURL("**/?view=process");
    await mobile.getByRole("heading", {name:"The OAuth process"}).waitFor();
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await mobile.close();
    console.log("Browser passed task movement, progress persistence, legacy migration, shared progress isolation, dark SPA navigation, mobile access and Linear handoff.");
  }
  if (process.argv.includes("--live")) {
    const query = "https://developers.asana.com/docs/oauth";
    let output;
    if (browser) {
      const probe = await browser.newPage();
      await probe.goto(base);
      const before = await probe.evaluate(() => window.__firstGrantDocument = crypto.randomUUID());
      const pending = probe.waitForResponse(response => response.url() === base + "/api/research");
      await probe.getByRole("combobox", { name: "Search providers by name or website" }).fill(query);
      await probe.getByRole("option", {name:/Research/}).click();
      output = await (await pending).text();
      await probe.waitForURL("**/?guide=*", {timeout:120000});
      await probe.getByRole("heading", {name:/Asana/}).first().waitFor();
      assert.equal(await probe.evaluate(() => window.__firstGrantDocument), before);
      await probe.close();
    } else {
      const response = await fetch(base + "/api/research", {method:"POST", body:JSON.stringify({query})});
      output = await response.text();
    }
    const events = output.trim().split("\n").map(s => JSON.parse(s));
    assert.ok(events.some(e => e.type === "progress"));
    const final = events.at(-1);
    assert.equal(final.type, "complete", final.message);
    const result = await (await fetch(base + "/?guide=" + final.versionId)).text();
    const data = JSON.parse(result.match(/id="initial-page">([\s\S]+?)<\/script>/)[1]);
    assert.ok(data.guide.sources.some(s => new URL(s.url).hostname.endsWith("asana.com")));
    console.log("Live run produced", data.guide.steps.length, "steps,", data.guide.sources.length, "sources,", data.guide.status);
    if (browser) {
      const page = await browser.newPage();
      await page.goto(base);
      const documentId = await page.evaluate(() => window.__firstGrantDocument = crypto.randomUUID());
      const posts = [];
      page.on("request", request => {
        if (request.method() === "POST" && new URL(request.url()).pathname === "/api/research") {
          posts.push(request.postDataJSON());
        }
      });
      const input = page.getByRole("combobox", { name: "Search providers by name or website" });
      await input.fill("Dropbox");
      await page.getByRole("option", { name: /Dropbox.*Composio-managed OAuth.*Research/i }).click();
      await page.waitForURL("**/?guide=*", { timeout: 160000 });
      await page.getByRole("heading", { name: "Dropbox OAuth guide" }).waitFor();
      const versionId = new URL(page.url()).searchParams.get("guide");
      const { guide } = await (await fetch(base + "/api/guides/" + versionId)).json();
      assert.ok(guide.steps.length > 0);
      await checkFreshBoard(page, guide.steps);
      await moveTask(page, guide.steps[0], "done");
      await checkProgress(page, 1, guide.steps.length);
      const sharedUrl = await sharedGuideUrl(page, base);
      assert.equal(guide.toolkitSlug, "dropbox");
      assert.ok(guide.sources.some(source => new URL(source.url).hostname === "docs.composio.dev"));
      assert.deepEqual(posts, [{ query: "Dropbox", toolkitSlug: "dropbox", refresh: false }]);
      await page.getByRole("button", { name: "Search providers", exact: true }).click();
      await page.getByRole("dialog").getByRole("combobox").fill("Dropbox");
      await page.getByRole("option", { name: /Dropbox.*Open guide/i }).click();
      assert.equal(page.url(), sharedUrl);
      assert.equal(posts.length, 1);
      assert.equal(await page.evaluate(() => window.__firstGrantDocument), documentId);
      const shared = await browser.newPage();
      await shared.goto(sharedUrl);
      await shared.getByRole("heading", { name: "Dropbox OAuth guide" }).waitFor();
      await checkFreshBoard(shared, guide.steps);
      await shared.close();
      await page.close();
      console.log("A directory selection generated a Dropbox task board in place, reopened the saved version, and worked in a new browser context.");
    }
  }
  console.log("Verified Sites Worker SSR, embedded assets, D1, catalog API, saved guide lookup and missing guide.");
} finally {
  await browser?.close();
  await runtime.dispose();
}

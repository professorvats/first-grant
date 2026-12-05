import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { expect } from "@playwright/test";
import { Miniflare } from "miniflare";

// Run the published Worker and its migrations. Only Composio and its consent page are fixtures.
export async function checkBufferStart(browser, guide, hosted) {
  const projectKey = "buffer-integration-fixture-key";
  const config = {
    id: "ac_fixture_buffer", name: "Buffer sandbox", toolkit: { slug: "buffer" },
    auth_scheme: "OAUTH2", is_composio_managed: false, status: "ENABLED",
  };
  const accountId = "ca_fixture_buffer";
  const redirectUrl = "https://connect.composio.dev/link/lk_firstgrantfixture";
  const canonical = "https://board.fixture.example";
  let generatedUser, active = false, writes = 0;
  async function upstream(request) {
    const url = new URL(request.url);
    if (url.origin !== "https://backend.composio.dev") return new Response(null, {status: 404});
    assert.equal(request.headers.get("x-api-key"), projectKey);
    if (url.pathname === "/api/v3/auth_configs" && request.method === "GET")
      return Response.json({ items: [config], next_cursor: null, total_pages: 1, current_page: 1, total_items: 1 });
    if (url.pathname === "/api/v3/auth_configs/" + config.id && request.method === "GET")
      return Response.json(config);
    if (url.pathname === "/api/v3/connected_accounts/link" && request.method === "POST") {
      const data = await request.json();
      assert.equal(data.auth_config_id, config.id);
      assert.equal(data.callback_url, canonical + "/api/buffer-return");
      assert.ok(typeof data.user_id === "string" && data.user_id.length >= 16);
      generatedUser = data.user_id;
      writes++;
      return Response.json({
        redirect_url: redirectUrl, link_token: "lk_firstgrantfixture",
        expires_at: new Date(Date.now() + 600_000).toISOString(), connected_account_id: accountId,
      }, {status: 201});
    }
    if (url.pathname === "/api/v3/connected_accounts/" + accountId && request.method === "GET") {
      return Response.json({
        id: accountId, user_id: generatedUser, toolkit: config.toolkit,
        auth_config: { id: config.id, auth_scheme: "OAUTH2", is_disabled: false },
        status: active ? "ACTIVE" : "INITIATED", is_disabled: false,
      });
    }
    assert.fail("Unexpected provider request: " + request.method + " " + url.pathname);
  }
  const runtime = new Miniflare({
    modules: true, scriptPath: new URL("../dist/server/index.js", import.meta.url).pathname,
    compatibilityDate: "2026-05-15", d1Databases: ["DB"], outboundService: upstream,
    bindings: { PUBLIC_ORIGIN: canonical, ...(hosted && { FIRST_GRANT_COMPOSIO_API_KEY: projectKey, FIRST_GRANT_BUFFER_AUTH_CONFIG_ID: config.id }) },
  });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    const base = (await runtime.ready).origin;
    const db = await runtime.getD1Database("DB");
    const migrations = new URL("../drizzle/", import.meta.url);
    for (const name of (await readdir(migrations)).filter(n => n.endsWith(".sql")).sort()) {
      const sql = await readFile(new URL(name, migrations), "utf8");
      for (const statement of sql.split("--> statement-breakpoint"))
        if (statement.trim()) await db.prepare(statement.trim()).run();
    }
    await db.prepare("INSERT INTO first_grant_guides VALUES(?,?,?,?,?)")
      .bind(guide.versionId, guide.slug, guide.scenarioId, guide.checkedAt, JSON.stringify(guide)).run();
    const boardUrl = base + "/?guide=" + guide.versionId;
    await page.goto(boardUrl);
    await page.getByRole("button", {name: "Prepare test connection", exact: true}).click();
    const panel = page.locator("[data-buffer-connection]").first();
    if (!hosted) {
      const keyInput = panel.getByLabel("Composio project API key", {exact:true});
      await keyInput.fill(projectKey);
      await panel.getByRole("button", {name: "Continue with project", exact: true}).click();
    }
    const signIn = page.getByRole("link", {name: "Sign in to Buffer", exact: true});
    await expect(signIn).toHaveAttribute("href", redirectUrl);
    await expect(signIn).toHaveAttribute("target", "_blank");
    const card = lane => page.locator('[data-task-status="' + lane + '"] [data-task-id="authorize"]');
    await expect(card("in-progress")).toBeVisible();
    assert.equal(writes, 1);
    await page.reload();
    if (!hosted) {
      await panel.getByLabel("Composio project API key", {exact:true}).fill(projectKey);
      await panel.getByRole("button", {name: "Resume checking", exact: true}).click();
    }
    await expect(card("in-progress")).toBeVisible();
    assert.equal(writes, 1, "Restoring a pending watch must never create a new connection");
    // A return message alone must only wake the authenticated check.
    const pending = page.waitForResponse(r => r.url().endsWith("/buffer-connection") && r.request().postDataJSON()?.action === "check");
    await page.evaluate(() => {
      const signal = new BroadcastChannel("first-grant:buffer-return");
      signal.postMessage("recheck");
      signal.close();
    });
    assert.equal((await (await pending).json()).status, "pending");
    await expect(card("in-progress")).toBeVisible();
    // The external consent page is a fixture. It redirects through the real return handler.
    await context.route(redirectUrl, route => route.fulfill({contentType:"text/html",
      body:'<title>Fixture consent</title><a href="' + base + '/api/buffer-return?status=success">Authorize</a>'}));
    await expect(signIn).toBeVisible();
    const newTab = context.waitForEvent("page");
    await signIn.click();
    const consent = await newTab;
    await consent.waitForLoadState();
    assert.equal(await consent.evaluate(() => window.opener), null);
    active = true;
    await consent.getByRole("link", {name:"Authorize"}).click();
    await expect(card("done")).toBeVisible({timeout:12000});
    await expect(card("done")).toContainText("Verified");
    await expect(page.locator('[data-task-status="done"] [data-task-id="register"]')).toHaveCount(0);
    assert.equal(writes, 1);
    assert.equal(page.url(), boardUrl);
    const disk = await page.evaluate(() => JSON.stringify([{...localStorage},{...sessionStorage}]));
    assert.ok(!disk.includes(projectKey));
    const recipient = await context.newPage();
    await recipient.goto(boardUrl);
    await expect(recipient.locator('[data-task-status="todo"] [data-task-id="authorize"]')).toBeVisible();
    assert.equal(writes, 1);
    assert.deepEqual(errors, []);
    console.log("Buffer " + (hosted ? "host-configured" : "personal-project") + " flow passed through the Worker, D1, a fixture consent page and authenticated account verification.");
  } finally {
    await context.close();
    await runtime.dispose();
  }
}

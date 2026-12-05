import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { Miniflare } from "miniflare";
import { checkConnectionContinuation } from "./verify-connection-watch.mjs";
import { checkBufferStart } from "./verify-buffer-start.mjs";

// Exercise the real Worker with the same ordered D1 migrations as deployment.
const migrationDir = new URL("../drizzle/", import.meta.url);
const migrations = [];
for (const name of (await readdir(migrationDir)).filter(name => name.endsWith(".sql")).sort()) {
  const source = await readFile(new URL(name, migrationDir), "utf8");
  migrations.push(...source.split("--> statement-breakpoint").map(sql => sql.trim()).filter(Boolean));
}
const testEntry = `import worker from "./site.mjs"; let migrated;
export default {async fetch(req, env, ctx) {
  await (migrated ??= env.DB.batch(${JSON.stringify(migrations)}.map(sql => env.DB.prepare(sql))));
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

async function moveTaskWithKeyboard(page, step, target) {
  const select = page.getByRole("combobox", {name: "Move " + step.title, exact: true});
  await select.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  const statuses = Object.keys(statusLabel);
  const option = status => page.getByRole("option", {name: statusLabel[status], exact: true});
  await page.keyboard.press("Home");
  await expect(option("todo")).toBeFocused();
  for (const status of statuses.slice(1, statuses.indexOf(target) + 1)) {
    await page.keyboard.press("ArrowDown");
    await expect(option(status)).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(cardIn(page, target, step)).toBeVisible();
}

async function verifyOrder(page, status, expectedIds) {
  const cards = boardColumn(page, status).locator("[data-task-id]");
  await expect.poll(() => cards.evaluateAll(nodes => nodes.map(node => node.dataset.taskId)))
    .toEqual(expectedIds);
}

async function pointIn(locator, yFraction = 0.5) {
  const box = await locator.boundingBox();
  assert.ok(box?.width && box.height, "The drag target must have visible dimensions");
  const point = {x: box.x + box.width / 2, y: box.y + box.height * yFraction};
  const inViewport = await locator.page().evaluate(({x, y}) =>
    x >= 0 && y >= 0 && x < innerWidth && y < innerHeight, point);
  assert.ok(inViewport, "The pointer must reach the target inside the viewport");
  return point;
}

async function gripCenter(page, step) {
  const grip = page.getByRole("button", {name: "Drag " + step.title, exact: true});
  await expect(grip).toBeVisible();
  await grip.evaluate(node => node.scrollIntoView({block: "center", inline: "nearest"}));
  return pointIn(grip);
}

async function dragWithMouse(page, step, target, {yFraction, cancel = false, outside = false} = {}) {
  const from = await gripCenter(page, step);
  const overlay = page.locator("[data-task-drag-overlay]");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  try {
    // Cross the pointer sensor's activation distance before picking a drop location.
    await page.mouse.move(from.x + 14, from.y, {steps: 3});
    await expect(overlay).toBeVisible();
    const to = await pointIn(target, yFraction);
    await page.mouse.move(to.x, to.y, {steps: 12});
    const insertion = page.locator("[data-task-insertion]").first();
    if (outside) await expect(insertion).toBeHidden();
    else await expect(insertion).toBeVisible();
    if (cancel) await page.keyboard.press("Escape");
  } finally {
    await page.mouse.up();
  }
  await expect(overlay).toBeHidden();
}

async function dragWithKeyboard(page, step, arrow, destination) {
  const grip = page.getByRole("button", {name: "Drag " + step.title, exact: true});
  await grip.focus();
  await page.keyboard.press("Space", {delay: 60});
  const overlay = page.locator("[data-task-drag-overlay]");
  await expect(overlay).toBeVisible();
  await page.keyboard.press(arrow);
  await expect(destination.locator("[data-task-insertion]")).toBeVisible();
  await page.keyboard.press("Space", {delay: 60});
  await expect(overlay).toBeHidden();
}

async function assertTouchTarget(locator, point) {
  const hit = await locator.evaluate((node, {x, y}) => node.contains(document.elementFromPoint(x, y)), point);
  assert.ok(hit, "The touch coordinates must hit the visible " + (await locator.getAttribute("aria-label") || await locator.innerText()));
}

async function dragWithTouch(page, step, targetStatus, holdBeforeRelease = false) {
  const from = await gripCenter(page, step);
  const tab = page.locator('[data-status-tab="' + targetStatus + '"]');
  const overlay = page.locator("[data-task-drag-overlay]");
  await assertTouchTarget(page.getByRole("button", {name: "Drag " + step.title, exact: true}), from);
  const to = await pointIn(tab);
  await assertTouchTarget(tab, to);
  // CDP drives Chromium's touch sensor, including normal pointer capture and scrolling.
  const session = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => session.send("Input.dispatchTouchEvent", {type, touchPoints});
  try {
    await send("touchStart", [from]);
    await send("touchMove", [{x: from.x + 14, y: from.y}]);
    await expect(overlay).toBeVisible();
    for (let n = 1; n <= 12; n++) {
      await send("touchMove", [{
        x: from.x + 14 + (to.x - from.x - 14) * n / 12,
        y: from.y + (to.y - from.y) * n / 12,
      }]);
    }
    await expect(tab).toHaveAttribute("data-hovered", "true");
    if (holdBeforeRelease) {
      // A finger held on the rail must keep its destination while edge autoscroll runs.
      await page.waitForTimeout(450);
      await assertTouchTarget(tab, to);
      await expect(tab).toHaveAttribute("data-hovered", "true");
    }
    await send("touchEnd", []);
    await expect(overlay).toBeHidden();
    await expect(cardIn(page, targetStatus, step)).toBeVisible();
  } finally {
    await session.detach();
  }
}

async function checkProgress(page, completed, total) {
  const bar = page.getByRole("progressbar", {name: "Task completion", exact: true});
  await expect(bar).toHaveAttribute("aria-valuenow", String(Math.round(100 * completed / total)));
}

async function checkFreshBoard(page, steps, checkId) {
  const count = steps.length + (checkId ? 1 : 0);
  const verified = steps.filter(step => step.verifiedByResearch === true);
  const board = page.getByRole("region", {name: "Task board", exact: true});
  await expect(board).toBeVisible();
  const statusPicker = board.getByRole("group", {name: "Task status"});
  const usesPicker = await statusPicker.isVisible();
  for (const [status, label] of Object.entries(statusLabel)) {
    if (usesPicker) await statusPicker.getByRole("button", {name: new RegExp("^" + label)}).click();
    await expect(boardColumn(page, status)).toHaveAccessibleName(label);
    await expect(boardColumn(page, status).getByRole("button", {name: /^Open /})).toHaveCount(status === "todo" ? count - verified.length : status === "done" ? verified.length : 0);
  }
  if (usesPicker) await statusPicker.getByRole("button", {name: /^To do/}).click();
  await checkProgress(page, verified.length, count);
  if (checkId) {
    const pending = boardColumn(page, "todo").locator('[data-task-id="' + checkId + '"]');
    await expect(pending).toBeVisible();
    await expect(pending.getByRole("combobox")).toHaveCount(0);
    await expect(pending.getByRole("button", {name: /^Drag /})).toHaveCount(0);
    await verifyOrder(page, "todo", [...steps.filter(step => !step.verifiedByResearch).map(step => step.id), checkId]);
  }
  for (const step of verified) {
    await expect(page.getByRole("button", {name: "Drag " + step.title, exact: true})).toHaveCount(0);
    await expect(page.getByRole("combobox", {name: "Move " + step.title, exact: true})).toHaveCount(0);
  }
}

async function checkLinearVerification(page, base, guide) {
  const [prepare, register] = guide.steps;
  const tasks = () => page.getByRole("tab", {name: "Tasks", exact: true}).click();
  const configure = () => page.getByRole("tab", {name: "Configuration", exact: true}).click();
  const validate = () => page.getByRole("button", {name: "Validate configuration", exact: true}).click();
  const link = page.getByRole("link", {name: "Review in Linear", exact: true});
  // The caller has validated the bundled example; its review link is available.
  await tasks();
  await checkProgress(page, 0, guide.steps.length);
  await cardIn(page, "todo", prepare).click();
  await page.getByRole("dialog").getByRole("button", {name: "Prepare configuration"}).click();
  await page.getByLabel("Public homepage").fill("https://create.firstgrant.dev");
  await page.getByLabel("OAuth callback URL").fill("https://create.firstgrant.dev/auth/callback");
  await validate();
  await expect(link).toBeVisible();
  const ownLink = await link.getAttribute("href");
  await tasks();
  await expect(cardIn(page, "done", prepare)).toBeVisible();
  await expect(cardIn(page, "todo", register)).toBeVisible();
  await checkProgress(page, 1, guide.steps.length);

  // Moving another task cannot persist a projected Done for the preparation.
  await moveTask(page, register, "in-progress");
  await page.reload();
  await expect(cardIn(page, "done", prepare)).toBeVisible();
  await configure();
  await expect(link).toHaveAttribute("href", ownLink);
  await page.getByLabel("OAuth callback URL").fill("");
  await expect(link).toHaveCount(0);
  await validate();
  await expect(page.getByText(/complete HTTP or HTTPS URL/)).toBeVisible();
  await tasks();
  await expect(cardIn(page, "todo", prepare)).toBeVisible();
  await expect(cardIn(page, "in-progress", register)).toBeVisible();

  // Re-entering the exact checked callback restores the same verified draft.
  await configure();
  await page.getByLabel("OAuth callback URL").fill("https://create.firstgrant.dev/auth/callback");
  await expect(link).toHaveAttribute("href", ownLink);
  await tasks();
  await expect(cardIn(page, "done", prepare)).toBeVisible();
  const parallel = await page.context().newPage();
  try {
    await parallel.goto(base + "/?guide=" + guide.versionId);
    await expect(cardIn(parallel, "todo", prepare)).toBeVisible();
    await moveTask(parallel, prepare, "in-progress");
    await expect(cardIn(page, "in-progress", prepare)).toBeVisible();
    await parallel.goto(base + "/?guide=linear-public-v1");
    await checkProgress(parallel, 0, guide.steps.length);
  } finally { await parallel.close(); }
  await configure();
  await expect(link).toHaveAttribute("href", ownLink);
  await page.getByRole("button", {name:"Use example details"}).click();
  await validate();
  await tasks();
  await expect(cardIn(page, "in-progress", prepare)).toBeVisible();
  await expect(cardIn(page, "in-progress", register)).toBeVisible();
  await checkProgress(page, 0, guide.steps.length);
}

async function checkLinearBoardAgent(browser, base) {
  const guide = (await (await fetch(base + "/api/guides/linear-public-v1")).json()).guide;
  const prepare = guide.steps.find(step => step.id === "prepare");
  const register = guide.steps.find(step => step.id === "register");
  const page = await browser.newPage();
  let recipient;
  const errors = [];
  const requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requests.push(request.url() + " " + (request.postData() || "")));
  try {
    await page.goto(base + "/?guide=" + guide.versionId);
    const run = page.getByRole("button", {name: "Validate app draft", exact: true});
    await run.click();
    await expect(page.locator("[data-agent-run]")).toContainText("OAuth callback URL");
    await expect(cardIn(page, "todo", prepare)).toBeVisible();
    await page.getByRole("button", {name: "Open configuration", exact: true}).click();
    await page.getByLabel("App display name").fill("Acme Linear Assistant");
    await page.getByLabel("Developer or company").fill("Issue Reader Tools");
    await page.getByLabel("Public homepage").fill("https://reader.example");
    await page.getByLabel("OAuth callback URL").fill("https://reader.example/oauth/return");

    // Validation runs while Configuration is open, with no manual submit or second Run.
    await expect(page.getByRole("tabpanel", {name: "Configuration"}).getByText(/Choose a name without/)).toBeVisible();
    await expect(page.getByRole("link", {name: "Review in Linear", exact: true})).toHaveCount(0);
    await page.getByLabel("App display name").fill("Issue Reader");
    await expect(page.getByRole("link", {name: "Review in Linear", exact: true})).toBeVisible();
    await page.getByRole("tab", {name: "Tasks", exact: true}).click();
    await expect(cardIn(page, "done", prepare)).toBeVisible();
    await expect(cardIn(page, "todo", register)).toBeVisible();
    await checkProgress(page, 1, guide.steps.length);
    const handoff = page.getByRole("link", {name: "Review in Linear", exact: true});
    await expect(handoff).toBeVisible();
    const providerURL = new URL(await handoff.getAttribute("href"));
    assert.equal(providerURL.origin + providerURL.pathname, "https://linear.app/settings/api/applications/new");
    const manifest = JSON.parse(providerURL.searchParams.get("manifest"));
    assert.equal(manifest.distribution, "public");
    assert.equal(manifest.oauth.client_name, "Issue Reader");
    assert.deepEqual(manifest.oauth.redirect_uris, ["https://reader.example/oauth/return"]);
    assert.ok(requests.every(request => !request.includes("reader.example")), "The board must keep draft data in this tab");
    await page.reload();
    await expect(page.getByRole("button", {name: "Pause checks", exact: true})).toBeVisible();
    await expect(handoff).toBeVisible();
    // A private portal return makes the criterion available. It cannot attest to registration.
    await page.context().route("https://linear.app/settings/api/applications/new**", route =>
      route.fulfill({contentType: "text/html", body: "<title>Fixture provider portal</title>"}));
    const newTab = page.context().waitForEvent("page");
    await handoff.click();
    const portal = await newTab;
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await portal.close();
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    const confirmation = page.getByRole("dialog");
    await expect(confirmation.getByText(register.doneWhen, {exact: true})).toBeVisible();
    await expect(page.locator('[data-task-status="in-progress"] [data-task-id="register"]')).toHaveCount(1);
    await confirmation.getByRole("button", {name: "Confirm completed"}).click();
    await expect(cardIn(page, "done", register)).toBeVisible();
    await expect(boardColumn(page, "done").locator('[data-task-id="register"]')).not.toContainText("Verified");
    const shared = await sharedGuideUrl(page, base);
    recipient = await browser.newPage();
    await recipient.goto(shared);
    await expect(cardIn(recipient, "todo", prepare)).toBeVisible();
    await expect(cardIn(recipient, "todo", register)).toBeVisible();
    await recipient.getByRole("button", {name: "Validate app draft", exact: true}).click();
    await expect(recipient.getByRole("button", {name: "Open configuration", exact: true})).toBeVisible();
    await expect(recipient.getByRole("link", {name: "Review in Linear", exact: true})).toHaveCount(0);
    await page.getByRole("button", {name: "Pause checks", exact: true}).click();
    await page.getByRole("tab", {name: "Configuration", exact: true}).click();
    await page.getByLabel("OAuth callback URL").fill("https://reader.example/changed");
    await page.getByRole("tab", {name: "Tasks", exact: true}).click();
    await expect(cardIn(page, "todo", prepare)).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", {name: "Validate app draft", exact: true})).toBeVisible();
    await expect(cardIn(page, "todo", prepare)).toBeVisible();
    assert.deepEqual(errors, []);
  } finally {
    await recipient?.close();
    await page.close();
  }
}

async function checkLiveDriveBoardAgent(browser, base) {
  const id = "drive-picked-v1";
  const path = "/api/guides/" + id + "/agent";
  const page = browser && await browser.newPage();
  let recipient;
  try {
    let result;
    if (page) {
      await page.goto(base + "/?guide=" + id);
      const guide = (await (await fetch(base + "/api/guides/" + id)).json()).guide;
      await checkFreshBoard(page, guide.steps, "agent-check-drive");
      const response = page.waitForResponse(r => new URL(r.url()).pathname === path && r.request().method() === "POST");
      await page.getByRole("button", {name: "Check Drive permission", exact: true}).click();
      const reply = await response;
      assert.equal(reply.status(), 200);
      result = await reply.json();
      await expect(boardColumn(page, "done").locator('[data-task-id="agent-check-drive"]')).toBeVisible();
      await expect(boardColumn(page, "todo").locator('[data-task-id="register"]')).toBeVisible();
      await checkProgress(page, 1, guide.steps.length + 1);
      const shared = await sharedGuideUrl(page, base);
      recipient = await browser.newPage();
      await recipient.goto(shared);
      await checkFreshBoard(recipient, guide.steps, "agent-check-drive");
    } else {
      const reply = await fetch(base + path, { method: "POST" });
      assert.equal(reply.status, 200);
      result = await reply.json();
    }
    assert.equal(result.versionId, id);
    assert.equal(result.result.status, "verified", result.result.message);
    assert.match(result.result.message, /drive\.file/);
    assert.match(result.result.message, /files\.get/);
    assert.ok(Number.isFinite(Date.parse(result.result.checkedAt)));
    assert.equal(new URL(result.result.url).hostname, "www.googleapis.com");
    console.log("The board agent verified drive.file against Google's live files.get discovery metadata.");
  } finally {
    await recipient?.close();
    await page?.close();
  }
}

async function checkLiveBufferBoardAgent(base) {
  const response = await fetch(base + "/api/research", {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({query: "Buffer", toolkitSlug: "buffer", refresh: true}),
  });
  assert.equal(response.status, 200);
  const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
  const complete = events.at(-1);
  assert.equal(complete.type, "complete", complete.message);
  const path = base + "/api/guides/" + complete.versionId;
  const original = (await (await fetch(path)).json()).guide;
  assert.equal(original.toolkitSlug, "buffer");
  const run = await fetch(path + "/agent", {method: "POST"});
  assert.equal(run.status, 200);
  const proof = (await run.json()).result;
  assert.equal(proof.status, "verified", proof.message);
  assert.match(proof.message, /OAuth/i);
  assert.match(proof.message, /sign.in|log.in/i);
  assert.equal(proof.handoffStepId, "register");
  assert.equal(proof.handoffUrl, "https://publish.buffer.com/settings/api");
  assert.ok(Number.isFinite(Date.parse(proof.checkedAt)));
  assert.deepEqual((await (await fetch(path)).json()).guide, original);
  console.log("Buffer's live check confirmed OAuth ownership and observed the sign-in handoff for registration.");
  return original;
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

async function checkBoardWorkflow(page, browser, base, guide, checkId) {
  const count = guide.steps.length + 1;
  const [first, second] = guide.steps;
  assert.ok(first && second);
  await page.goto(base + "/?guide=" + guide.versionId);
  await checkFreshBoard(page, guide.steps, checkId);
  await checkTaskDetails(page, "todo", first);
  const ids = guide.steps.map(step => step.id);
  const customOrder = [second.id, first.id, ...ids.slice(2), checkId];
  const key = "first-grant:checklist:" + guide.versionId;
  const snapshot = () => page.evaluate(key => localStorage.getItem(key), key);
  const firstCard = boardColumn(page, "todo").locator("[data-task-id]").first();
  await dragWithMouse(page, second, firstCard, {yFraction: 0.2});
  await verifyOrder(page, "todo", customOrder);
  await page.reload();
  await verifyOrder(page, "todo", customOrder);
  const beforeCancel = await snapshot();
  assert.ok(beforeCancel);
  const emptyLane = status => boardColumn(page, status).getByRole("heading");
  await dragWithMouse(page, first, emptyLane("in-progress"), {cancel: true});
  await verifyOrder(page, "todo", customOrder);
  await verifyOrder(page, "in-progress", []);
  assert.equal(await snapshot(), beforeCancel, "Escape must preserve the saved order and statuses");
  await dragWithMouse(page, first, page.getByRole("link", {name: "Dashboard", exact: true}), {outside: true});
  await verifyOrder(page, "todo", customOrder);
  assert.equal(await snapshot(), beforeCancel, "Dropping outside the board must preserve saved progress");
  const thirdCard = boardColumn(page, "todo").locator("[data-task-id]").nth(2);
  await dragWithKeyboard(page, second, "ArrowDown", thirdCard);
  await verifyOrder(page, "todo", [...ids, checkId]);
  await dragWithKeyboard(page, first, "ArrowRight", boardColumn(page, "in-progress"));
  await expect(cardIn(page, "in-progress", first)).toBeVisible();
  await checkProgress(page, 0, count);
  await dragWithMouse(page, first, emptyLane("done"));
  await expect(cardIn(page, "done", first)).toBeVisible();
  await moveTaskWithKeyboard(page, second, "in-progress");
  await checkProgress(page, 1, count);

  await page.reload();
  await expect(cardIn(page, "done", first)).toBeVisible();
  await expect(cardIn(page, "in-progress", second)).toBeVisible();
  await checkProgress(page, 1, count);

  const sharedUrl = await sharedGuideUrl(page, base);
  const recipient = await browser.newPage();
  try {
    await recipient.goto(sharedUrl);
    await expect(recipient.getByRole("heading", {name: guide.provider + " OAuth guide", exact: true})).toBeVisible();
    await checkFreshBoard(recipient, guide.steps, checkId);
  } finally { await recipient.close(); }

  // Users of the previous board already have two kinds of progress and no saved order.
  await page.evaluate(({key, firstId, secondId}) => {
    localStorage.setItem(key, JSON.stringify({version: 2, inProgress: [firstId], done: [secondId]}));
  }, {key, firstId: first.id, secondId: second.id});
  await page.reload();
  await verifyOrder(page, "in-progress", [first.id]);
  await verifyOrder(page, "done", [second.id]);
  await checkProgress(page, 1, count);
  await moveTask(page, first, "todo");
  await expect.poll(async () => JSON.parse(await snapshot()).version).toBe(3);

  // Recreate the persisted shape from the pre-board UI, including a deleted step ID.
  await page.evaluate(({key, id}) => {
    localStorage.setItem(key, JSON.stringify([id, id, "removed-step"]));
  }, {key, id: second.id});
  await page.reload();
  await expect(cardIn(page, "done", second)).toBeVisible();
  await expect(cardIn(page, "todo", first)).toBeVisible();
  await checkProgress(page, 1, count);
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key))
    .toEqual({version: 3, order: ids, inProgress: [], done: [second.id]});

  await moveFromTaskDetails(page, first, "todo", "Start task", "in-progress");
  await moveFromTaskDetails(page, first, "in-progress", "Mark done", "done");
  await checkProgress(page, 2, count);
  await moveFromTaskDetails(page, first, "done", "Reopen task", "in-progress");
  await checkProgress(page, 1, count);

  await page.getByRole("tab", {name: "Setup details", exact: true}).click();
  const details = page.getByRole("tabpanel", {name: "Setup details"});
  await expect(details).toBeVisible();
  await expect(details).not.toContainText(guide.summary);
  await expect(details).not.toContainText(guide.effort.text);
  const estimate = page.getByRole("button", {name: /^Setup estimate,/});
  await estimate.click();
  await expect(estimate).toHaveText(new RegExp("Setup estimate"));
  await expect(estimate).toContainText(guide.effort.text);
  await estimate.click();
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
    const searchProbe = await browser.newPage();
    const researchRequests = [];
    await searchProbe.route("**/api/research", route => {
      researchRequests.push(route.request().postDataJSON());
      return route.fulfill({ status: 200, contentType: "application/x-ndjson",
        body: [
          JSON.stringify({ type: "progress", message: "Checking the official documentation." }),
          JSON.stringify({ type: "complete", versionId: "notion-direct-v1", message: "Guide ready." }),
        ].join("\n") + "\n" });
    });
    for (const [term, submit] of [["Not", "enter"], ["https://provider.example.org/dev/oauth", "button"], ["Notion", "button"]]) {
      await searchProbe.goto(base);
      const field = searchProbe.getByRole("combobox", { name: "Search providers by name or website" });
      await field.fill(term);
      if (submit === "enter") await field.press("Enter");
      else await searchProbe.getByRole("button", { name: "Research app" }).click();
      await searchProbe.waitForURL("**/?guide=notion-direct-v1");
      assert.equal(researchRequests.at(-1).query, term);
      assert.equal(researchRequests.at(-1).refresh, true);
      await searchProbe.getByText("Research complete · View activity").click();
      await expect(searchProbe.getByText("Checking the official documentation.")).toBeVisible();
    }
    assert.equal(researchRequests.length, 3);
    await searchProbe.close();
    const dashboard = await browser.newPage();
    await dashboard.goto(base);
    await expect(dashboard.getByRole("heading", { name: "OAuth guide library" })).toBeVisible();
    await dashboard.getByRole("button", { name: "Connect an agent" }).click();
    const downloadUrl = await dashboard.getByRole("link", { name: "Download connector" }).getAttribute("href");
    const archive = await fetch(base + downloadUrl);
    assert.equal(archive.status, 200);
    assert.equal(Buffer.from(await archive.arrayBuffer()).readUInt16BE(0), 0x1f8b);
    await dashboard.keyboard.press("Escape");
    await dashboard.getByRole("link", { name: "Open Linear guide" }).click();
    await dashboard.waitForURL("**/?guide=linear-private-v1");
    await expect(dashboard.getByRole("button", { name: "Open configuration", exact: true })).toBeVisible();
    await expect(dashboard.locator("[data-agent-run]")).toContainText("Developer up next");
    await dashboard.getByRole("button", { name: "Validate app draft", exact: true }).click();
    await expect(dashboard.locator("[data-agent-run]")).toContainText("OAuth callback URL");
    const file = dashboard.waitForEvent("download");
    await dashboard.getByRole("button", { name: "Download handoff" }).click();
    const handoff = await file;
    const note = await readFile(await handoff.path(), "utf8");
    assert.match(note, /## Next action/);
    assert.match(note, /## Sources/);
    assert.match(note, /## Last agent check/);
    await dashboard.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(dashboard.getByRole("region", { name: "Recent agent checks" })).toContainText("Needs attention");
    await dashboard.reload();
    await expect(dashboard.getByRole("region", { name: "Recent agent checks" })).toContainText("Linear");
    await dashboard.close();
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base);
    const documentId = await page.evaluate(() => window.__firstGrantDocument = crypto.randomUUID());
    const query = page.getByRole("combobox", { name: "Search providers by name or website" });
    await query.fill("Notion");
    await page.getByRole("option", { name: /Notion.*Open guide/i }).first().click();
    await page.waitForURL("**/?guide=notion-direct-v1");
    await page.getByRole("combobox", { name: "Setup option" }).click();
    await page.getByRole("option", { name: /Marketplace/i }).click();
    await page.waitForURL("**/?guide=notion-marketplace-v2");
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
    await checkLinearVerification(page, base, (await (await fetch(base + "/api/guides/linear-private-v1")).json()).guide);
    await checkLinearBoardAgent(browser, base);
    const {guide: notionGuide} = await (await fetch(base + "/api/guides/notion-direct-v1")).json();
    await checkBoardWorkflow(page, browser, base, notionGuide, "agent-check-notion");
    assert.deepEqual(errors, []);
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await mobile.goto(base + "/?guide=drive-whole-v1");
    const {guide: mobileGuide} = await (await fetch(base + "/api/guides/drive-whole-v1")).json();
    await checkFreshBoard(mobile, mobileGuide.steps, "agent-check-drive");
    assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Mobile task board overflows viewport");
    await dragWithTouch(mobile, mobileGuide.steps[0], "in-progress");
    await moveTask(mobile, mobileGuide.steps[0], "done");
    await checkProgress(mobile, 1, mobileGuide.steps.length + 1);
    await moveTask(mobile, mobileGuide.steps[0], "in-progress");
    await checkTaskDetails(mobile, "in-progress", mobileGuide.steps[0]);
    await mobile.getByRole("button", { name: "Open navigation" }).click();
    const sheet = mobile.getByRole("dialog");
    await sheet.getByRole("link", { name: "OAuth process", exact: true }).click();
    await mobile.waitForURL("**/?view=process");
    await mobile.getByRole("heading", {name:"The OAuth process"}).waitFor();
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await mobile.close();

    const scrolledPhone = await browser.newPage({viewport: {width: 375, height: 710}, isMobile: true, hasTouch: true});
    try {
      await scrolledPhone.goto(base + "/?guide=" + mobileGuide.versionId);
      const last = mobileGuide.steps.at(-1);
      await expect(cardIn(scrolledPhone, "todo", last)).toBeAttached();
      await scrolledPhone.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect.poll(() => scrolledPhone.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      // The status target is pinned above cards that occupy the same screen coordinates.
      const stickyTab = scrolledPhone.locator('[data-status-tab="in-progress"]');
      assert.ok((await pointIn(stickyTab)).y < 70, "The drop target should be pinned near the viewport top");
      await dragWithTouch(scrolledPhone, last, "in-progress", true);
      await verifyOrder(scrolledPhone, "in-progress", [last.id]);
      await verifyOrder(scrolledPhone, "todo", [...mobileGuide.steps.slice(0, -1).map(step => step.id), "agent-check-drive"]);
    } finally {
      await scrolledPhone.close();
    }
    console.log("Browser passed mouse and touch dragging on fresh and scrolled boards, persistent ordering, cancellation, menu and sheet actions, legacy migration, shared progress isolation, SPA navigation and Linear handoff.");
  }
  if (process.argv.includes("--live")) {
    await checkLiveDriveBoardAgent(browser, base);
    const bufferGuide = await checkLiveBufferBoardAgent(base);
    if (browser) {
      await checkConnectionContinuation(browser, base, bufferGuide);
      await checkBufferStart(browser, bufferGuide, true);
      await checkBufferStart(browser, bufferGuide, false);
    }
    const query = "https://developers.asana.com/docs/oauth";
    let output;
    if (browser) {
      const probe = await browser.newPage();
      await probe.addInitScript(() => {
        const originalFetch = window.fetch.bind(window);
        window.fetch = async (...args) => {
          const response = await originalFetch(...args);
          if (new URL(response.url).pathname === "/api/research") {
            window.__firstGrantResearchBody = response.clone().text();
          }
          return response;
        };
      });
      await probe.goto(base);
      const before = await probe.evaluate(() => window.__firstGrantDocument = crypto.randomUUID());
      await probe.getByRole("combobox", { name: "Search providers by name or website" }).fill(query);
      await probe.getByRole("button", {name:"Research app", exact:true}).click();
      await probe.waitForURL("**/?guide=*", {timeout:120000});
      output = await probe.evaluate(() => window.__firstGrantResearchBody);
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
      await checkFreshBoard(page, guide.steps, "agent-check-toolkit");
      const verified = guide.steps.filter(step => step.verifiedByResearch);
      assert.ok(verified.length, "Dropbox research should verify at least one public artifact");
      await cardIn(page, "done", verified[0]).click();
      const proof = page.getByRole("dialog").getByRole("region", {name:"Evidence"});
      await expect(proof).toBeVisible();
      await expect(proof).toContainText(verified[0].evidence.text);
      await expect(proof.getByRole("button", {name:/View source/}).first()).toBeVisible();
      await expect(page.getByRole("dialog").getByRole("button",{name:"Reopen task"})).toHaveCount(0);
      await page.keyboard.press("Escape");
      await moveTask(page, guide.steps.find(step => !step.verifiedByResearch), "done");
      await checkProgress(page, verified.length + 1, guide.steps.length + 1);
      const sharedUrl = await sharedGuideUrl(page, base);
      assert.equal(guide.toolkitSlug, "dropbox");
      assert.ok(guide.sources.some(source => new URL(source.url).hostname === "docs.composio.dev"));
      assert.deepEqual(posts, [{ query: "Dropbox", toolkitSlug: "dropbox", refresh: true }]);
      await page.getByRole("button", { name: "Search providers", exact: true }).click();
      await page.getByRole("dialog").getByRole("combobox").fill("Dropbox");
      await page.getByRole("option", { name: /Dropbox.*Open guide/i }).click();
      assert.equal(page.url(), sharedUrl);
      assert.equal(posts.length, 1);
      assert.equal(await page.evaluate(() => window.__firstGrantDocument), documentId);
      const shared = await browser.newPage();
      await shared.goto(sharedUrl);
      await shared.getByRole("heading", { name: "Dropbox OAuth guide" }).waitFor();
      await checkFreshBoard(shared, guide.steps, "agent-check-toolkit");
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

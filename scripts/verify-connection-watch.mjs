import assert from "node:assert/strict";
import { expect } from "@playwright/test";

/** Real hosted Buffer board. Only Composio's authenticated verification response is a controlled fixture. */
export async function checkConnectionContinuation(browser, base, guide) {
  assert.equal(guide.toolkitSlug, "buffer");
  const id = guide.versionId;
  const endpoint =
    base + "/api/guides/" + encodeURIComponent(id) + "/connection-check";
  const shared = base + "/?guide=" + encodeURIComponent(id);
  const fields = {
    userId: "watch-fixture-owner-826",
    accountId: "ca_watch_fixture_826",
    apiKey: "ui-fixture-key-826",
  };
  const checkedAt = new Date().toISOString();
  const proofKey = "first-grant:connection-proof:" + id;
  const context = await browser.newContext();
  const page = await context.newPage();
  let recipient;
  let reply = "pending";
  let verifiedReplies = 0;
  let totalReads = 0;
  const unexpectedRequests = [];
  const errors = [];
  const messages = {
    pending: "Awaiting consent for the test connection.",
    input: "Check the intended test user ID.",
    verified:
      "An active connection belongs to the intended test user for Buffer.",
  };
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const text = request.url() + " " + (request.postData() ?? "");
    if (
      request.url() !== endpoint &&
      Object.values(fields).some((value) => text.includes(value))
    ) {
      unexpectedRequests.push(new URL(request.url()).pathname);
    }
  });
  await page.route(endpoint, async (route) => {
    assert.equal(route.request().method(), "POST");
    assert.deepEqual(route.request().postDataJSON(), fields);
    totalReads++;
    if (reply === "verified") verifiedReplies++;
    await route.fulfill({
      json: {
        versionId: id,
        status: reply,
        checkedAt,
        message: messages[reply],
      },
    });
  });
  const disclosure = page.getByRole("button", {
    name: "Verify a test connection",
    exact: true,
  });
  const widget = page.locator("[data-agent-run] [data-connection-watch]");
  const card = (p, status) =>
    p.locator('[data-task-status="' + status + '"] [data-task-id="authorize"]');
  const guideStatuses = () =>
    page
      .locator("[data-task-status] [data-task-id]")
      .evaluateAll((items) =>
        Object.fromEntries(
          items.map((el) => [
            el.dataset.taskId,
            el.closest("[data-task-status]").dataset.taskStatus,
          ]),
        ),
      );
  const storage = () =>
    page.evaluate(() =>
      JSON.stringify({
        local: { ...localStorage },
        session: { ...sessionStorage },
      }),
    );
  const assertPrivate = async () => {
    const raw = await storage();
    for (const value of Object.values(fields))
      assert.equal(
        raw.includes(value),
        false,
        "No connection field belongs in browser storage",
      );
  };
  async function submit() {
    await widget
      .getByLabel("Intended test user ID", { exact: true })
      .fill(fields.userId);
    await widget
      .getByLabel("Connected account ID", { exact: true })
      .fill(fields.accountId);
    await widget
      .getByLabel("Composio project API key", { exact: true })
      .fill(fields.apiKey);
    await widget
      .getByRole("button", { name: "Check connection", exact: true })
      .click();
  }
  try {
    await page.goto(shared);
    const publicCheck = page.waitForResponse(
      (r) =>
        r.url() === base + "/api/guides/" + id + "/agent" &&
        r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Prepare test connection", exact: true }).click();
    const publicResult = await (await publicCheck).json();
    assert.equal(
      publicResult.result.status,
      "verified",
      publicResult.result.message,
    );
    await expect(
      page.locator(
        '[data-task-status="done"] [data-task-id="agent-check-toolkit"]',
      ),
    ).toBeVisible();
    const before = await guideStatuses();
    assert.equal(before.authorize, "todo");
    assert.equal(before.register, "todo");
    await disclosure.click();
    assert.equal(totalReads, 0, "Opening the form does not send credentials");

    // An explicit stop drops the temporary key and restores the guide's own task status.
    await submit();
    await expect(widget.getByRole("status")).toContainText(messages.pending);
    await expect(card(page, "in-progress")).toBeVisible();
    await expect(widget.getByLabel("Composio project API key")).toHaveCount(0);
    await assertPrivate();
    await widget
      .getByRole("button", { name: "Stop checking", exact: true })
      .click();
    await expect(card(page, "todo")).toBeVisible();
    await expect(widget.getByLabel("Composio project API key")).toHaveValue("");
    const stoppedReads = totalReads;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    assert.equal(totalReads, stoppedReads);

    reply = "input";
    await submit();
    await expect(widget.getByRole("status")).toContainText(messages.input);
    await expect(card(page, "todo")).toBeVisible();
    await expect(widget.getByLabel("Composio project API key")).toHaveValue("");

    // The person finishes consent in the fixture. Returning to the tab is the only subsequent action.
    reply = "pending";
    await submit();
    await expect(widget.getByRole("status")).toContainText(messages.pending);
    await expect(card(page, "in-progress")).toBeVisible();
    reply = "verified";
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(card(page, "done")).toBeVisible();
    await expect(
      widget.getByRole("button", {
        name: "Check another connection",
        exact: true,
      }),
    ).toBeVisible();
    assert.equal(verifiedReplies, 1);
    assert.deepEqual(await guideStatuses(), { ...before, authorize: "done" });
    assert.equal(
      await page.evaluate((key) => sessionStorage.getItem(key), proofKey),
      checkedAt,
    );
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), proofKey),
      null,
    );
    const finishedReads = totalReads;

    await card(page, "done")
      .getByRole("button", { name: /^Open / })
      .click();
    await expect(
      page
        .getByRole("dialog")
        .getByRole("heading", { name: "Connection verified" }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toContainText(messages.verified);
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(card(page, "done")).toBeVisible();
    assert.deepEqual(await guideStatuses(), { ...before, authorize: "done" });
    assert.equal(totalReads, finishedReads);
    await assertPrivate();
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"], {
        origin: base,
      });
    const share = page.getByRole("button", {
      name: "Share guide",
      exact: true,
    });
    await share.click();
    await expect(share).toContainText("Link copied");
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      shared,
    );
    recipient = await page.context().newPage();
    await recipient.goto(shared);
    await expect(card(recipient, "todo")).toBeVisible();
    assert.equal(
      await recipient.evaluate((key) => sessionStorage.getItem(key), proofKey),
      null,
    );
    const { guide: published } = await (
      await fetch(base + "/api/guides/" + encodeURIComponent(id))
    ).json();
    assert.deepEqual(
      published,
      guide,
      "Personal verification leaves the published evidence and setup tasks unchanged",
    );
    assert.deepEqual(unexpectedRequests, []);
    assert.deepEqual(errors, []);
    console.log(
      "Buffer connection continuation passed with a controlled authenticated-response fixture: pending, stop, input, focus, verified, reload and private sharing.",
    );
  } finally {
    await recipient?.close();
    await context.close();
  }
}

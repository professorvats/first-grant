import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { runLinearPreparation } from "../src/lib/board-linear-agent";
import { isAgentArmed, setAgentArmed } from "../src/lib/board-agent-watch";
import {
  draftSignature,
  exampleLinearFields,
  hasLinearPreparation,
  linearOverrideKey,
  overrideLinearPreparation,
  readLinearDraft,
  saveLinearDraft,
} from "../src/lib/linear-draft-progress";
import {
  readProgressSnapshot,
  taskProgressKey,
} from "../src/lib/task-progress";

const version = "linear-private-v1";
const personal = {
  appName: "Issue Reader",
  developer: "Build Co",
  homepage: "https://build.example",
  callback: "https://build.example/oauth/return",
};

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
  };
}

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
beforeEach(() => {
  const mock = Object.assign(new EventTarget(), {
    sessionStorage: memoryStorage(),
    localStorage: memoryStorage(),
  });
  Object.defineProperty(globalThis, "window", {
    value: mock,
    configurable: true,
  });
});
afterEach(() => {
  if (originalWindow)
    Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

test("missing, unchanged example and unsupported versions have no receipt or handoff", async () => {
  const empty = await runLinearPreparation(version);
  assert.equal(empty.status, "input");
  for (const label of [
    "app display name",
    "developer or company",
    "public homepage",
    "OAuth callback URL",
  ]) {
    assert.ok(empty.message.includes(label));
  }
  saveLinearDraft(version, { fields: { ...personal, callback: " " } });
  const partial = await runLinearPreparation(version);
  assert.match(partial.message, /OAuth callback URL/);
  assert.doesNotMatch(partial.message, /app display name/);
  saveLinearDraft(version, { fields: { ...exampleLinearFields } });
  const sample = await runLinearPreparation(version);
  assert.equal(sample.status, "input");
  assert.match(sample.message, /example details/);
  assert.equal(sample.url, undefined);
  assert.equal(readLinearDraft(version).receipt, undefined);
  assert.equal((await runLinearPreparation("other-v1")).status, "input");
});

test("returns exact schema errors and preserves a previous receipt for its original draft", async () => {
  const receipt = { signature: draftSignature(personal), manualRevision: null };
  const fields = {
    ...personal,
    appName: "My Linear Agent",
    callback: "missing-scheme",
  };
  saveLinearDraft(version, { fields, receipt });
  const result = await runLinearPreparation(version);
  assert.equal(result.status, "input");
  assert.match(result.message, /name without/);
  assert.match(result.message, /callback/);
  assert.equal(result.url, undefined);
  assert.deepEqual(readLinearDraft(version).receipt, receipt);
  assert.equal(hasLinearPreparation(version), false);
});

test("validates a personal draft locally, credits only preparation, and produces the provider form", async () => {
  for (const [versionId, distribution] of [
    ["linear-private-v1", "private"],
    ["linear-public-v1", "public"],
  ]) {
    saveLinearDraft(versionId, { fields: personal });
    overrideLinearPreparation(versionId);
    const revision = readProgressSnapshot(linearOverrideKey(versionId));
    let observations = 0;
    window.addEventListener("first-grant:task-progress", () => observations++);
    const result = await runLinearPreparation(versionId);
    assert.equal(result.status, "verified");
    assert.equal(observations, 1);
    const handoff = new URL(result.url!);
    assert.equal(
      handoff.origin + handoff.pathname,
      "https://linear.app/settings/api/applications/new",
    );
    const manifest = JSON.parse(handoff.searchParams.get("manifest")!);
    assert.equal(manifest.distribution, distribution);
    assert.equal(manifest.oauth.client_name, personal.appName);
    assert.deepEqual(manifest.oauth.redirect_uris, [personal.callback]);
    assert.equal(hasLinearPreparation(versionId), true);
    assert.deepEqual(readLinearDraft(versionId).receipt, {
      signature: draftSignature(personal),
      manualRevision: revision,
    });
    assert.equal(readProgressSnapshot(taskProgressKey(versionId)), null);
    assert.deepEqual(await runLinearPreparation(versionId), result);
    assert.equal(observations, 1);
  }
});

test("a concurrent edit or manual move wins over an in-flight validation", async () => {
  saveLinearDraft(version, { fields: personal });
  const pendingEdit = runLinearPreparation(version);
  const latest = { ...personal, developer: "Another company" };
  saveLinearDraft(version, { fields: latest });
  assert.equal((await pendingEdit).status, "input");
  assert.deepEqual(readLinearDraft(version), {
    fields: latest,
    receipt: undefined,
  });
  const pendingMove = runLinearPreparation(version);
  overrideLinearPreparation(version);
  assert.equal((await pendingMove).status, "input");
  assert.equal(hasLinearPreparation(version), false);
  assert.equal(readLinearDraft(version).receipt, undefined);
});

test("a watcher resumes in the same tab, stays guide-scoped and honors pause and manual overrides", () => {
  const savedTab = window.sessionStorage;
  assert.equal(isAgentArmed(version), false);
  setAgentArmed(version, true);
  assert.equal(isAgentArmed(version), true);
  assert.equal(isAgentArmed("linear-public-v1"), false);
  Object.defineProperty(window, "sessionStorage", {
    value: memoryStorage(),
    configurable: true,
  });
  assert.equal(isAgentArmed(version), false);
  Object.defineProperty(window, "sessionStorage", {
    value: savedTab,
    configurable: true,
  });
  assert.equal(isAgentArmed(version), true);
  overrideLinearPreparation(version);
  assert.equal(isAgentArmed(version), false);
  setAgentArmed(version, true);
  assert.equal(isAgentArmed(version), true);
  setAgentArmed(version, false);
  assert.equal(isAgentArmed(version), false);
  setAgentArmed("composio-buffer-snapshot", true);
  assert.equal(isAgentArmed("composio-buffer-snapshot"), true);
  assert.equal(isAgentArmed(version), false);
});

test("aborting a validation before its schema resolves leaves no receipt", async () => {
  saveLinearDraft(version, { fields: personal });
  const controller = new AbortController();
  const pending = runLinearPreparation(version, controller.signal);
  controller.abort();
  assert.equal((await pending).status, "input");
  assert.equal(readLinearDraft(version).receipt, undefined);
});

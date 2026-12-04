import assert from "node:assert/strict";
import { test } from "node:test";
import { getSeedGuide } from "../src/data/guides";
import {
  agentCheckFor,
  handoffFor,
  parseAgentRun,
  readAgentRun,
  reviewSavedEvidence,
  saveAgentRun,
  subscribeAgentRun,
} from "../src/lib/board-agent";
import type { Guide } from "../src/lib/types";

test("a board run selects a check with observable criteria independent of the account tasks", () => {
  for (const id of [
    "drive-whole-v1",
    "drive-whole-v2",
    "drive-picked-v1",
    "notion-direct-v1",
    "notion-marketplace-v2",
  ]) {
    const guide = getSeedGuide(id)!;
    const check = agentCheckFor(guide)!;
    assert.equal(check.kind, id.startsWith("drive") ? "drive" : "notion");
    assert.ok(!guide.steps.some((s) => s.id === check.step.id));
    assert.equal(check.step.owner, "Agent");
  }
  assert.equal(agentCheckFor(getSeedGuide("linear-private-v1")!), null);
  const guide: Guide = {
    ...getSeedGuide("notion-direct-v1")!,
    origin: "research",
    toolkitSlug: "buffer",
  };
  assert.equal(
    agentCheckFor(guide),
    null,
    "unattributed metadata earns no status",
  );
  const directory = {
    ...guide,
    sources: [{ ...guide.sources[0], id: "directory" }],
  };
  assert.equal(agentCheckFor(directory)?.kind, "toolkit");
  const web = {
    ...directory,
    toolkitSlug: undefined,
    steps: [
      {
        ...guide.steps[0],
        id: "registration",
        evidence: {
          kind: "documented" as const,
          sourceIds: ["directory"],
          text: "registration",
        },
      },
    ],
  };
  assert.equal(agentCheckFor(web)?.kind, "registration");
});

test("handoff skips verified and completed work, then resolves the remaining owner in guide order", () => {
  const guide = getSeedGuide("notion-marketplace-v2")!;
  const statuses = new Map(
    guide.steps.map((s) => [s.id, "done" as const] as const),
  );
  assert.equal(handoffFor(guide, statuses), undefined);
  statuses.delete("listing-response");
  statuses.delete("listing-outcome");
  assert.equal(handoffFor(guide, statuses)?.owner, "Provider");
  statuses.set("listing-response", "done");
  assert.equal(handoffFor(guide, statuses)?.id, "listing-outcome");
});

test("stored observations stay scoped to a guide, reject invalid links and survive out-of-order responses", () => {
  const values = new Map<string, string>();
  const host = Object.assign(new EventTarget(), {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: host,
  });
  try {
    const result = {
      status: "verified" as const,
      message: "Observed the documented scope.",
      checkedAt: "2026-12-04T10:00:00Z",
      url: "https://developers.google.com/drive",
    };
    let updates = 0;
    const unsubscribe = subscribeAgentRun("a", () => {
      updates++;
    });
    saveAgentRun("a", result);
    saveAgentRun("a", {
      ...result,
      status: "blocked",
      checkedAt: "2026-12-04T09:59:58Z",
    });
    assert.deepEqual(parseAgentRun(readAgentRun("a")), result);
    assert.equal(readAgentRun("b"), null);
    assert.equal(updates, 1);
    unsubscribe();
    for (const value of [
      { ...result, handoffUrl: "javascript:alert(1)" },
      { ...result, checkedAt: "" },
      { ...result, status: "done" },
    ]) {
      assert.equal(parseAgentRun(JSON.stringify(value)), null);
    }
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});

test("an evidence-only handoff counts cited tasks and preserves unresolved questions", () => {
  const guide = getSeedGuide("notion-direct-v1")!;
  const sample = { ...guide, sources: [guide.sources[0]], unknowns: ["Who approves the install?"],
    steps: [
      { ...guide.steps[0], evidence: { kind: "documented" as const, sourceIds: [guide.sources[0].id], text: "Documented" } },
      { ...guide.steps[0], evidence: { kind: "estimate" as const, sourceIds: [guide.sources[0].id], text: "Estimate" } },
    ] };
  const result = reviewSavedEvidence(sample);
  assert.equal(result.status, "blocked");
  assert.match(result.message, /1 of 2 tasks cite supporting evidence/);
  assert.match(result.message, /Who approves the install/);
  assert.ok(Date.parse(result.checkedAt));
});

import assert from "node:assert/strict";
import test from "node:test";
import { seedGuides } from "../src/data/guides";

test("every starter scenario has its own stable guide and valid evidence references", () => {
  assert.equal(new Set(seedGuides.map((guide) => guide.slug)).size, 3);
  assert.equal(new Set(seedGuides.map((guide) => guide.versionId)).size, 6);
  for (const guide of seedGuides) {
    const ids = new Set(guide.sources.map((source) => source.id));
    assert.equal(ids.size, guide.sources.length);
    assert.equal(new Set(guide.steps.map((step) => step.id)).size, guide.steps.length);
    for (const source of guide.sources) {
      assert.equal(new URL(source.url).protocol, "https:");
      assert.ok(source.excerpt.trim().length > 0);
      assert.ok(Date.parse(source.checkedAt));
    }
    for (const finding of [guide.wait, guide.difficulty, guide.effort, ...guide.steps.map((step) => step.evidence)]) {
      if (finding.kind === "tested" || finding.kind === "documented") assert.ok(finding.sourceIds.length > 0);
      for (const id of finding.sourceIds) assert.ok(ids.has(id), guide.versionId + " missing source " + id);
    }
    assert.ok(guide.steps.some((step) => step.phase === "First test"));
    assert.ok(guide.steps.every((step) => step.doneWhen && step.blocker && step.owner));
    assert.ok(guide.unknowns.length > 0);
  }
});

test("branches attach the right waits to the right milestones", () => {
  const byId = Object.fromEntries(seedGuides.map((guide) => [guide.versionId, guide]));
  assert.match(byId["drive-whole-v1"].wait.text, /6 weeks/);
  assert.doesNotMatch(byId["drive-picked-v1"].wait.text, /6 weeks/);
  assert.match(byId["notion-marketplace-v1"].wait.text, /hear back/);
  assert.equal(byId["notion-direct-v1"].steps.some((step) => step.phase === "Marketplace listing"), false);
  assert.equal(byId["linear-public-v1"].wait.kind, "unknown");
});

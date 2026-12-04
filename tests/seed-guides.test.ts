import assert from "node:assert/strict";
import test from "node:test";
import { getSeedGuide, seedGuides } from "../src/data/guides";
import { catalog, matchSavedGuide } from "../src/lib/catalog";

test("every starter scenario has its own stable guide and valid evidence references", () => {
  assert.equal(new Set(seedGuides.map((guide) => guide.slug)).size, 3);
  assert.equal(new Set(seedGuides.map((guide) => guide.versionId)).size, 5);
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
  assert.match(getSeedGuide("drive-whole-v2")!.wait.text, /6 weeks/);
  assert.doesNotMatch(byId["drive-picked-v1"].wait.text, /6 weeks/);
  assert.match(byId["notion-marketplace-v2"].wait.text, /hear back/);
  assert.equal(byId["notion-direct-v1"].steps.some((step) => step.phase === "Marketplace listing"), false);
  assert.equal(byId["linear-public-v1"].wait.kind, "unknown");
});

test("whole-Drive launch planning checks the permitted application type before scope review", () => {
  const guide = getSeedGuide("drive-whole-v2")!;
  const first = guide.steps[0];
  assert.equal(first.id, "eligibility");
  assert.equal(first.owner, "Developer");
  for (const category of [/backup or sync/, /productivity or education/, /reporting or security/]) {
    assert.match(first.action, category);
  }
  assert.match(first.blocker, /Google’s verification team/);
  assert.match(first.blocker, /drive\.file/);
  assert.deepEqual(first.evidence.sourceIds, ["eligible-apps", "classification"]);
  assert.match(guide.wait.text, /eligible app/);
  const assessment = guide.steps.find(step => step.id === "assessment")!;
  assert.equal(assessment.owner, "Developer");
  assert.match(assessment.action, /assessor evaluates the app/);
  assert.match(assessment.action, /Google decides/);
  assert.ok(!getSeedGuide("drive-picked-v1")!.steps.some(step => step.id === "eligibility"));
});

test("Notion's first decision and the developer's response are separate tasks", () => {
  const guide = getSeedGuide("notion-marketplace-v2")!;
  const decision = guide.steps.find(step => step.id === "listing-response")!;
  const followup = guide.steps.find(step => step.id === "listing-outcome")!;
  assert.equal(decision.owner, "Provider");
  assert.match(decision.doneWhen, /first review outcome/);
  assert.match(decision.doneWhen, /request for changes/);
  assert.equal(followup.owner, "Developer");
  assert.match(followup.action, /resubmit/);
  assert.ok(guide.steps.indexOf(followup) > guide.steps.indexOf(decision));
  assert.ok(!getSeedGuide("notion-direct-v1")!.steps.some(step => step.id === "listing-outcome"));
});

test("existing share links retain the original contents and the catalog selects the corrected versions", () => {
  const providers = catalog([]);
  assert.equal(matchSavedGuide(providers, "Google Drive"), "drive-picked-v1");
  assert.equal(matchSavedGuide(providers, "Google Drive", "whole-drive"), undefined);
  assert.deepEqual(
    providers.find((provider) => provider.slug === "google-drive")?.scenarios.map((scenario) => scenario.id),
    ["picked-files"],
  );
  assert.equal(matchSavedGuide(providers, "Notion", "marketplace"), "notion-marketplace-v2");
  assert.equal(getSeedGuide("drive-whole-v1")!.steps[0].id, "choose-scope");
  assert.equal(getSeedGuide("notion-marketplace-v1")!.steps.at(-1)?.doneWhen, "Notion approves the listing and it appears in the Marketplace.");
  assert.equal(getSeedGuide("unknown-shared-version"), undefined);
});

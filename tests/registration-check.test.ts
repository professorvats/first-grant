import assert from "node:assert/strict";
import { test } from "node:test";
import { checkRegistrationEntry } from "../src/lib/research/registration-check";
import { checkedGuide } from "../src/lib/checked-guide";
import { deriveGuide } from "../src/lib/research/extractive";
import type { Fact } from "../src/lib/research/evidence";
import type { Doc } from "../src/lib/research/document";

const checkedAt = "2026-12-04T12:00:00Z";
const site = "fixture.org";
const docs = "https://docs.fixture.org/oauth";
const portal = "https://fixture.org/settings/oauth-apps";
const identity = { site, name: "Fixture", entry: new URL(docs) };
const facts: Fact[] = ["authorization", "registration"].map((kind) => ({
  id: kind,
  kind,
  title: "OAuth",
  section: "Getting started",
  excerpt: "Register the application in your developer settings.",
  url: docs + "#app",
  checkedAt,
}));
const guide = deriveGuide(identity, "", facts, checkedAt);
const makePage = (url: string): Doc => ({
  url: docs,
  title: "Fixture OAuth",
  blocks: [],
  links: [{ url, title: "Application settings" }],
});
const signal = new AbortController().signal;
const noop = () => {};

test("a documented same-provider settings redirect records exactly the observed sign-in handoff", async () => {
  const updated = checkedGuide(
    await checkRegistrationEntry(
      guide,
      [makePage(portal)],
      site,
      signal,
      noop,
      async (url, _, allowed) => {
        assert.equal(url, portal);
        assert.equal(allowed(new URL(portal)), true);
        assert.equal(
          allowed(
            new URL("https://fixture.org/login?return_to=/settings/oauth-apps"),
          ),
          false,
        );
        throw new Error("redirect ends the anonymous probe");
      },
    ),
  );
  assert.deepEqual(
    updated.steps.filter((s) => s.verifiedByResearch).map((s) => s.id),
    ["locate-registration"],
  );
  assert.equal(
    updated.steps.find((s) => s.id === "registration")?.verifiedByResearch,
    undefined,
  );
  const observation = updated.sources.find(
    (s) => s.id === "registration-check",
  )!;
  assert.equal(observation.url, portal);
  assert.match(observation.excerpt, /redirected.*sign-in/);
  assert.equal(observation.checkedAt, checkedAt);
});

test("a missing, external or unrelated portal and an unreadable settings page earn no completion", async () => {
  for (const link of [
    "https://other.org/settings/oauth-apps",
    "https://fixture.org/oauth/authorize",
    portal + "?action=submit",
  ]) {
    const untested = await checkRegistrationEntry(
      guide,
      [makePage(link)],
      site,
      signal,
      noop,
      async () => assert.fail("unqualified URL must not be fetched"),
    );
    assert.equal(untested, guide);
  }
  const partial = await checkRegistrationEntry(
    guide,
    [makePage(portal)],
    site,
    signal,
    noop,
    async () => ({
      url: portal,
      mime: "text/html",
      body: "<title>Maintenance</title>",
    }),
  );
  assert.equal(
    partial.steps.some((s) => s.verifiedByResearch),
    false,
  );
  assert.ok(partial.unknowns.some((q) => q.includes("could not verify")));
});

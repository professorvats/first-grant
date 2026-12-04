import assert from "node:assert/strict";
import test from "node:test";
import { buildManifest, linearReviewUrl, registrationErrors, validateManifest } from "../src/data/linear-manifest";

const example = { appName: "Acme Assistant", developer: "Acme", homepage: "https://example.org", callback: "https://example.org/oauth/linear/callback" };

test("Linear's public schema accepts the corrected draft and its prefilled URL round trips", () => {
  for (const distribution of ["public", "private"] as const) {
    const manifest = buildManifest(example, distribution);
    assert.equal(validateManifest(manifest), true, JSON.stringify(validateManifest.errors));
    const handoff = new URL(linearReviewUrl(manifest));
    assert.equal(handoff.origin + handoff.pathname, "https://linear.app/settings/api/applications/new");
    assert.deepEqual(JSON.parse(handoff.searchParams.get("manifest")!), manifest);
  }
});

test("the rejected app name and missing callback produce field-level recovery", () => {
  const manifest = buildManifest({ ...example, appName: "Acme Linear Assistant", callback: "" }, "private");
  assert.equal(validateManifest(manifest), false);
  const errors = registrationErrors(validateManifest.errors);
  assert.match(errors.appName!, /name without/);
  assert.match(errors.callback!, /callback/);
});

test("the public application requires a website URL and developer identity", () => {
  const manifest = buildManifest({ ...example, homepage: "some text", developer: "x" }, "public");
  assert.equal(validateManifest(manifest), false);
  const errors = registrationErrors(validateManifest.errors);
  assert.ok(errors.developer);
  assert.ok(errors.homepage);
});

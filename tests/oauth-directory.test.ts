import assert from "node:assert/strict";
import test from "node:test";
import snapshot from "../src/data/composio-directory.json";
import { createRequire } from "node:module";
const requireFromProject = createRequire(process.cwd() + "/package.json");
const { buildDirectory, directoryRows } = requireFromProject(
  "./scripts/sync-oauth-directory.mjs",
) as {
  buildDirectory: (
    feed: unknown[],
    markdown: string,
    faqs: Map<string, string>,
    date: string,
    revision: string,
  ) => typeof snapshot;
  directoryRows: (
    markdown: string,
  ) => Map<string, { name: string; mode: string }>;
};

const rows = snapshot.entries;
test("the offline directory has unique slugs, both published categories and method-level coverage", () => {
  assert.ok(rows.length >= 100);
  assert.equal(rows.length, new Set(rows.map((entry) => entry.slug)).size);
  assert.equal(snapshot.counts.total, rows.length);
  assert.equal(
    snapshot.counts.managed,
    rows.filter((entry) => entry.mode === "managed").length,
  );
  assert.equal(
    snapshot.counts.custom,
    rows.filter((entry) => entry.mode === "custom").length,
  );
  for (const e of rows) {
    assert.equal(e.toolkitUrl, "https://docs.composio.dev/toolkits/" + e.slug);
    assert.ok(e.oauthMethods.length > 0);
    assert.ok(e.oauthMethods.every((method) => method.includes("OAUTH")));
    assert.ok(
      e.managedMethods.every((method) => e.oauthMethods.includes(method)),
    );
    assert.equal(e.mode, e.managedMethods.length ? "managed" : "custom");
    if (e.providerUrl) assert.equal(new URL(e.providerUrl).protocol, "https:");
  }
  assert.deepEqual(rows.find((e) => e.slug === "googledrive")?.managedMethods, [
    "OAUTH2",
  ]);
  assert.ok(rows.some((e) => e.oauthMethods.includes("DCR_OAUTH")));
});

const markdown = `## Composio-managed OAuth available (1)
| [Sample](/toolkits/sample.md) | \`SAMPLE\` |
## Bring your own OAuth app (1)
| [Another](/toolkits/another.md) | \`ANOTHER\` |
`;
const feed = [
  {
    slug: "sample",
    name: "Sample",
    authSchemes: ["OAUTH2", "API_KEY"],
    composioManagedAuthSchemes: ["OAUTH2"],
  },
  { slug: "another", name: "Another", authSchemes: ["DCR_OAUTH"] },
];
test("refresh fails before publication on a truncated source or inconsistent classification", () => {
  assert.throws(
    () => directoryRows(markdown.replace("available (1)", "available (2)")),
    /Incomplete/,
  );
  assert.throws(
    () =>
      buildDirectory(
        feed.slice(0, 1),
        markdown,
        new Map(),
        "2026-12-04",
        "fixture",
      ),
    /Incomplete/,
  );
  assert.throws(
    () =>
      buildDirectory(
        [{ ...feed[0], composioManagedAuthSchemes: [] }, feed[1]],
        markdown,
        new Map(),
        "2026-12-04",
        "fixture",
      ),
    /differs/,
  );
});
test("unknown provider websites stay absent and an unrelated external link cannot become a vendor hint", () => {
  const faqs = new Map([
    ["sample", "[Provider docs](https://example.com/oauth)"],
  ]);
  const result = buildDirectory(feed, markdown, faqs, "2026-12-04", "fixture");
  assert.ok(result.entries.every((e) => !("providerUrl" in e)));
});

import assert from "node:assert/strict";
import { test } from "node:test";
import snapshot from "../src/data/composio-directory.json";
import type { DirectoryResearchTarget } from "../src/lib/directory-types";
import { checkedGuide } from "../src/lib/checked-guide";
import { composeDirectoryGuide } from "../src/lib/research/directory-guide";
import {
  parseToolkitPage,
  providerPassages,
  type ToolkitDocuments,
} from "../src/lib/research/toolkit-documents";
import { selectPublicAddress } from "../src/lib/research/network";

const checkedAt = "2030-01-01T00:00:00.000Z";

test("managed installation and developer-owned distribution use their own approvals", () => {
  const facts = [["admin", "Workspace admins may restrict installation."],
    ["pilot", "Use unlisted distribution for a customer pilot."],
    ["commercial", "Submit commercial apps for Marketplace review."]].map(([kind, excerpt]) => ({
    kind, excerpt, title: "App distribution", section: kind, checkedAt,
    id: kind, url: "https://example.com/docs/distribution",
  }));
  const managed = checkedGuide(composeDirectoryGuide(target, docs, "example.com", facts, "", checkedAt));
  assert.ok(managed.steps.some(s => s.id === "workspace-approval" && s.owner === "Workspace admin"));
  assert.ok(!managed.steps.some(s => s.id === "register"));
  for (const [route, expected] of [["own-pilot", /unlisted/], ["own-commercial", /Marketplace/]] as const) {
    const guide = checkedGuide(composeDirectoryGuide(target, docs, "example.com", facts, "", checkedAt, route));
    assert.ok(guide.steps.some(s => s.id === "register"));
    assert.match(guide.steps.find(s => s.id === "launch")!.action, expected);
    assert.equal(guide.wait.kind, "unknown");
    assert.equal(guide.scenarioId, route);
  }
});
const target: DirectoryResearchTarget = {
  name: "Example Calendar",
  slug: "example_calendar",
  mode: "managed",
  oauthMethods: ["OAUTH2", "S2S_OAUTH2"],
  managedMethods: ["OAUTH2"],
  toolkitUrl: "https://docs.composio.dev/toolkits/example_calendar",
};
const raw = [
  "# Example Calendar",
  "- **Auth:** OAUTH2, S2S_OAUTH2",
  "- **Composio-managed OAuth available?** Yes",
  "- **Slug:** `EXAMPLE_CALENDAR`",
  "",
  "### Create the provider app",
  "",
  "1. Open the developer dashboard and register your application.",
  "",
  "## Tools",
  "",
  "### Get or create token",
  "",
  "**Slug:** `EXAMPLE_CALENDAR_READ_OR_CREATE`",
  "",
  "Creates a token for this account.",
  "",
  "### Get current user",
  "",
  "**Slug:** `EXAMPLE_CALENDAR_CURRENT_USER`",
  "",
  "Retrieves the authenticated user's profile.",
  "",
  "### List Events",
  "",
  "**Slug:** `EXAMPLE_CALENDAR_LIST_EVENTS`",
  "",
  "Lists visible events.",
].join("\n");
const docs: ToolkitDocuments = {
  canonical: target.toolkitUrl,
  page: parseToolkitPage(target.slug, target.toolkitUrl, raw),
  configLine: undefined,
  directoryLine: undefined,
  connectLine: undefined,
};

test("source matching requires the toolkit slug and selects a read operation from this toolkit", () => {
  assert.equal(
    parseToolkitPage("example_drive", target.toolkitUrl, raw),
    undefined,
  );
  assert.equal(docs.page?.operation?.slug, "EXAMPLE_CALENDAR_CURRENT_USER");
  const altered = raw.replace(
    "Retrieves the authenticated user's profile.",
    "Creates an access token for the current user.",
  );
  assert.equal(
    parseToolkitPage(target.slug, target.toolkitUrl, altered)?.operation?.slug,
    "EXAMPLE_CALENDAR_LIST_EVENTS",
  );
});

test("managed guides anchor ownership in the source snapshot and separate optional custom registration", () => {
  const g = checkedGuide(
    composeDirectoryGuide(target, docs, "example.com", [], "", checkedAt),
  );
  assert.equal(g.slug, "composio-example-calendar");
  assert.equal(g.status, "partial");
  assert.match(g.nextAction, /managed OAuth 2/);
  assert.match(g.summary, /server-to-server/);
  assert.equal(g.wait.kind, "unknown");
  assert.equal(
    g.steps.find((s) => s.id === "register"),
    undefined,
  );
  assert.match(
    g.steps.find((s) => s.id === "custom-option")!.action,
    /developer dashboard/,
  );
  assert.equal(
    g.sources.find((s) => s.id === "directory")?.checkedAt,
    snapshot.checkedAt,
  );
  assert.equal(
    g.sources.find((s) => s.id === "directory")?.url,
    snapshot.source,
  );
  assert.equal(g.sources.find((s) => s.id === "toolkit")?.checkedAt, checkedAt);
  assert.ok(g.steps.every((s) => s.evidence.kind !== "tested"));
});

test("an unreadable toolkit still gives an attributed path with no invented setup attempt", () => {
  const missingDocs = { ...docs, page: undefined };
  for (const [method, pattern] of [
    ["DCR_OAUTH", /registration flow/],
    ["S2S_OAUTH2", /service identity/],
  ] as const) {
    const t = {
      ...target,
      mode: "custom" as const,
      managedMethods: [],
      oauthMethods: [method],
    };
    const g = checkedGuide(
      composeDirectoryGuide(t, missingDocs, undefined, [], "", checkedAt),
    );
    assert.match(g.steps[0].doneWhen, pattern);
    assert.equal(
      g.steps.some((s) => s.id === "register" || s.id === "authorize"),
      false,
    );
    assert.deepEqual(
      g.sources.map((s) => s.id),
      ["directory"],
    );
    assert.equal(g.effort.kind, "unknown");
    assert.equal(g.wait.kind, "unknown");
    assert.ok(g.unknowns.some((t) => t.includes("live toolkit")));
  }
});

test("conflicting live auth metadata pauses the setup path", () => {
  const changed = { ...docs, page: { ...docs.page!, managed: false } };
  const g = checkedGuide(
    composeDirectoryGuide(target, changed, undefined, [], "", checkedAt),
  );
  assert.match(g.nextAction, /compare/);
  assert.equal(
    g.steps.some((s) => s.id === "authorize" || s.id === "first-call"),
    false,
  );
  assert.equal(g.effort.kind, "unknown");
});

test("an unrelated product on the same suite domain cannot become provider evidence", async () => {
  const anotherProduct = {
    ...target,
    slug: "google_calendar_archive",
    name: "Google Calendar Archive",
    providerUrl:
      "https://developers.google.com/workspace/drive/api/guides/api-specific-auth",
  };
  const otherDocs = {
    ...docs,
    page: {
      ...docs.page!,
      links: [
        {
          title: "Gmail scope guide",
          url: "https://developers.google.com/workspace/gmail/api/auth/scopes",
        },
      ],
    },
  };
  const result = await providerPassages(
    anotherProduct,
    otherDocs,
    new AbortController().signal,
    checkedAt,
  );
  assert.equal(result.site, "google.com");
  assert.deepEqual(result.facts, []);
});

test("only NAT64 duplicates of a validated public address may be ignored when pinning a socket", () => {
  const public4 = { address: "1.1.1.1", family: 4 };
  const translated = { address: "64:ff9b::101:101", family: 6 };
  assert.deepEqual(selectPublicAddress([translated, public4]), public4);
  assert.equal(selectPublicAddress([translated]), undefined);
  assert.equal(
    selectPublicAddress([{ address: "64:ff9b::a00:1", family: 6 }, public4]),
    undefined,
  );
  assert.equal(
    selectPublicAddress([{ address: "::1", family: 6 }, public4]),
    undefined,
  );
  assert.equal(
    selectPublicAddress([{ address: "10.0.0.1", family: 4 }, public4]),
    undefined,
  );
});

test("only finding a documented read operation is automatically complete", () => {
  const guide = checkedGuide(
    composeDirectoryGuide(target, docs, undefined, [], "", checkedAt),
  );
  const verified = guide.steps.filter((step) => step.verifiedByResearch);
  assert.deepEqual(
    verified.map((step) => step.id),
    ["select-test-operation"],
  );
  assert.match(verified[0].action, /EXAMPLE_CALENDAR_CURRENT_USER/);
  assert.deepEqual(verified[0].evidence.sourceIds, ["operation"]);
  assert.throws(
    () =>
      checkedGuide({
        ...guide,
        steps: guide.steps.map((step) =>
          step.id === "first-call"
            ? { ...step, verifiedByResearch: true }
            : step,
        ),
      }),
    /Verified task/,
  );
  for (const page of [
    undefined,
    { ...docs.page!, managed: false },
    { ...docs.page!, operation: undefined },
  ]) {
    const partial = composeDirectoryGuide(
      target,
      { ...docs, page },
      undefined,
      [],
      "",
      checkedAt,
    );
    assert.equal(
      partial.steps.some((step) => step.verifiedByResearch),
      false,
    );
  }
});

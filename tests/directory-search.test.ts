import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { catalog } from "../src/lib/catalog";
import { seedGuides } from "../src/data/guides";
import { getDirectoryEntry, searchDirectory, savedDirectoryProvider } from "../src/lib/directory-search";
import { parseResearchInput } from "../src/lib/research-request";
import { POST } from "../src/app/api/research/route";
import type { ProviderResult } from "../src/lib/types";

test("directory search joins ready scenarios and keeps other products from the same company discoverable", () => {
  const providers = catalog([]);
  const google = searchDirectory("Google", providers);
  assert.equal(google[0].slug, "googledrive");
  assert.equal(google[0].guideId, "drive-picked-v1");
  const gmail = google.find(row => row.slug === "gmail");
  assert.ok(gmail);
  assert.equal(gmail.guideId, undefined);
  assert.equal(searchDirectory("GOOGLE-DRIVE", providers)[0]?.guideId, "drive-picked-v1");
  assert.deepEqual(searchDirectory("Nonexistent App Example", providers), []);
  assert.ok(searchDirectory("", providers).some(row => !row.guideId));
  assert.equal(searchDirectory("github", providers, 1).length, 1);
});

test("provider identity survives name changes and separate toolkits on a shared domain", () => {
  const gmail = getDirectoryEntry("gmail")!;
  const drive = getDirectoryEntry("googledrive")!;
  const saved: ProviderResult = {
    toolkitSlug: "gmail", name: "Mail", domain: "google.com", slug: "composio-gmail",
    description: "Mail setup", scenarios: [{ id: "external-web", label: "Web", versionId: "saved-mail" }],
  };
  assert.equal(savedDirectoryProvider(gmail, [saved]), saved);
  assert.equal(savedDirectoryProvider(drive, [saved]), undefined);
  const legacy = { ...saved, name: "Gmail", toolkitSlug: undefined };
  assert.equal(savedDirectoryProvider(gmail, [legacy]), legacy);
  assert.equal(savedDirectoryProvider(gmail, [legacy, { ...legacy, slug: "another-client" }]), undefined);
});

test("documented provider URLs may select a toolkit and ambiguous suite hosts stay on free-text research", () => {
  const dropbox = getDirectoryEntry("dropbox")!;
  assert.ok(dropbox.providerUrl);
  const result = searchDirectory(dropbox.providerUrl, []);
  assert.equal(result[0]?.slug, dropbox.slug);
  assert.equal(result[0]?.matchesWebsite, true);
  for (const url of ["developers.google.com", "https://www.dropbox.com/unrelated/guide"]) {
    assert.ok(searchDirectory(url, []).every(row => !row.matchesWebsite));
  }
});

test("the saved library merges an older free-text guide with a directory version for the same product", () => {
  const legacy = { ...seedGuides[0], origin: "research" as const, slug: "vendor-example", domain: "vendor.example", provider: "Vendor Mail", scenarioId: "external-web" };
  const tagged = { ...legacy, slug: "composio-vendormail", toolkitSlug: "vendormail", versionId: "new-mail" };
  const calendar = { ...tagged, provider: "Vendor Calendar", slug: "composio-vendorcalendar", toolkitSlug: "vendorcalendar", versionId: "new-calendar" };
  const providers = catalog([tagged, calendar, legacy], "vendor");
  assert.equal(providers.length, 2);
  assert.deepEqual(providers.find(p => p.toolkitSlug === "vendormail")?.scenarios.map(s => s.versionId), ["new-mail"]);
});

test("directory research takes its product name, methods and website only from the catalog", () => {
  const parsed = parseResearchInput({ toolkitSlug: "notion", query: "A different product", providerUrl: "https://example.com", mode: "other" });
  assert.equal(parsed.query, "Notion");
  assert.deepEqual(parsed.toolkit, getDirectoryEntry("notion"));
  assert.throws(() => parseResearchInput({ toolkitSlug: "unknown-toolkit-made-up", query: "Notion" }), /OAuth directory/);
  assert.throws(() => parseResearchInput({ toolkitSlug: ["notion"], query: "Notion" }), /OAuth directory/);
});

test("selecting a saved directory entry opens the exact version without starting a research run", async () => {
  process.env.FIRST_GRANT_DATA_DIR = mkdtempSync(join(tmpdir(), "first-grant-directory-"));
  const lookup = (body: object) => POST(new Request("https://example.com/api/research", {
    method: "POST", body: JSON.stringify(body),
  }));
  const scenario = catalog([]).find(row => row.slug === "notion")!.scenarios[1];
  const actual = await lookup({ toolkitSlug: "notion", scenario: scenario.id });
  assert.deepEqual(await actual.json(), { type: "complete", message: "Opened the saved guide.", versionId: scenario.versionId, shareUrl: "https://example.com/?guide=" + scenario.versionId });
  const drive = await lookup({ toolkitSlug: "googledrive" });
  assert.equal((await drive.json()).versionId, "drive-picked-v1");
  assert.equal((await lookup({ toolkitSlug: "googledrive", scenario: "whole-drive" })).status, 400);
  assert.equal((await lookup({ toolkitSlug: "googledrive", scenario: "fictional" })).status, 400);
});

test("plain names resolve exact directory products and documentation URLs keep their original research entry", () => {
  assert.equal(parseResearchInput({query:"Twitch"}).toolkit?.slug, "twitch");
  assert.equal(parseResearchInput({query:"Twit"}).toolkit, undefined);
  const docs = "https://docs.gitea.com/development/oauth2-provider/";
  assert.equal(parseResearchInput({query:docs}).query, docs);
  assert.equal(parseResearchInput({query:docs}).toolkit, undefined);
});

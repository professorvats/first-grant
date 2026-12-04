import { test } from "node:test";
import assert from "node:assert/strict";
import { GET } from "../src/app/api/guides/[versionId]/route";
import { validGuideId, workspaceHref, workspaceLocation } from "../src/lib/workspace-location";

test("library, process and shared guide addresses all resolve to the same document path", () => {
  for (const view of ["library", "process", "guide"] as const) {
    const guideId = view === "guide" ? "drive-whole-v1" : null;
    const url = new URL(workspaceHref(view, guideId), "https://example.com");
    assert.equal(url.pathname, "/");
    assert.deepEqual(workspaceLocation(url.searchParams), { view, guideId });
  }
});

test("guide reads return immutable evidence or an explicit missing-guide error", async () => {
  const req = new Request("https://example.com/api/guides/drive-picked-v1");
  const response = await GET(req, {params: Promise.resolve({versionId:"drive-picked-v1"})});
  assert.equal(response.status,200);
  const {guide} = await response.json();
  assert.equal(guide.provider, "Google Drive");
  assert.ok(guide.sources.length);
  assert.equal(validGuideId("not/a/guide"),false);
  assert.equal((await GET(req,{params:Promise.resolve({versionId:"not/a/guide"})})).status, 404);
});

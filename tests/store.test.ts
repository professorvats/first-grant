import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { seedGuides } from "../src/data/guides";
import { getGuide, listProviders, saveGuide, findSavedGuide } from "../src/lib/store";
import { checkedGuide } from "../src/lib/checked-guide";
import { parseResearchInput } from "../src/lib/research-request";

test("shared snapshots are immutable and provider lookup opens the latest researched scenario", async () => {
  process.env.FIRST_GRANT_DATA_DIR = mkdtempSync(join(tmpdir(), "first-grant-store-"));
  const provider = "Readback " + randomUUID().slice(0,8);
  const slug = provider.toLowerCase().replace(" ", "-");
  const first = checkedGuide({ ...seedGuides[0], slug, provider, domain: slug+".org", origin:"research", versionId: randomUUID(), checkedAt:"2026-10-01" });
  const second = { ...first, versionId:randomUUID(), summary:"Updated guide", checkedAt:"2026-10-02" };
  await saveGuide(first);
  await saveGuide(second);
  assert.deepEqual(await getGuide(first.versionId), first);
  assert.equal((await getGuide(second.versionId))?.summary, "Updated guide");
  assert.equal(await findSavedGuide(provider), second.versionId);
  assert.equal((await listProviders(slug))[0].scenarios.length, 1);
  await assert.rejects(saveGuide(first));
  assert.equal(await getGuide(randomUUID()), null);
});

test("library guides pass evidence checks and bad references fail", () => {
  for (const seed of seedGuides) assert.equal(checkedGuide(seed).versionId,seed.versionId);
  assert.throws(() => checkedGuide({ ...seedGuides[0], wait: { kind:"documented", sourceIds:["unretrieved"], text:"A wait" } }));
});

test("research accepts names and public documentation, and excludes private URLs and credentials", () => {
  assert.equal(parseResearchInput({query:"Asana"}).query,"Asana");
  assert.equal(parseResearchInput({query:"github.com/docs"}).query,"https://github.com/docs");
  for (const query of ["localhost","http://example.com","https://login:secret@example.com/","https://example.com/?key=value","127.0.0.1"]) {
    assert.throws(() => parseResearchInput({query}));
  }
});

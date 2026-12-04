import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDoc } from "../src/lib/research/document";
import { resolveFirstRead, applyFirstRead } from "../src/lib/research/operation-permission";
import { deriveGuide } from "../src/lib/research/extractive";
import { collectEvidence } from "../src/lib/research/evidence";
import { checkedGuide } from "../src/lib/checked-guide";

const base = "https://docs.example.org";
const path = "/v1/labels";
const auth = "## Permission scopes\n\n| Name | Description |\n| --- | --- |\n" +
  "| data:read | Grants read-only access to application data, including labels and tasks. |\n" +
  "| data:write | Grants read and write access to application data, including labels and tasks. |";
const api = {
  openapi: "3.1.0", info: { title: "Fixture API" }, tags: [{ name: "Authorization", description: auth }],
  paths: { [path]: { get: { summary: "Get Labels", description: "Get all user labels.", tags: ["Labels"] } } },
};
function spec(data: unknown) { return parseDoc(base + "/spec.json", JSON.stringify(data), "application/json"); }

test("List Labels cites the exact provider method and read-only grant before consent", () => {
  const docs = [spec(api), parseDoc(base + "/labels.md", "### Get Labels\n\n`GET /v1/labels`", "text/markdown"),
    parseDoc(base + "/auth.md", auth, "text/markdown")];
  const read = resolveFirstRead(docs, "List Labels")!;
  assert.deepEqual(read.scopes, ["data:read"]);
  assert.equal(read.endpoint.url, base + "/labels.md");
  assert.equal(read.permission.url, base + "/auth.md");
  assert.equal(resolveFirstRead(docs, "List Tasks"), undefined);
  const registration = parseDoc(base + "/oauth", "# OAuth\n\nOAuth applications request access on behalf of a user.\n\n" +
    "Register your app in the developer console to receive the client ID.\n\nUsers approve access to your app.\n\n" +
    "Use the access token to make API calls for the user.", "text/markdown");
  const now = "2026-12-05";
  const guide = checkedGuide(applyFirstRead(deriveGuide({ name: "Fixture", site: "example.org", entry: new URL(base) },
    "", collectEvidence([registration], now), now), read));
  const call = guide.steps.find(s => s.id === "test")!;
  assert.match(call.action, /GET \/v1\/labels.*data:read/);
  assert.equal(call.owner, "Developer");
  assert.equal(call.verifiedByResearch, undefined);
  assert.ok(call.evidence.sourceIds.includes("first-read-permission"));
  assert.match(guide.steps.find(s => s.id === "permissions")!.title, /data:read/);
});

test("an ambiguous operation or a conflicting endpoint rule blocks collection-scope inference", () => {
  const get = api.paths[path].get;
  for (const paths of [
    { ...api.paths, "/v2/labels": {get} },
    { [path]: { get: { ...get, description: "Get all user labels. Requires administrator access." } } },
    { [path]: { get: { ...get, security: [] } } },
  ]) assert.equal(resolveFirstRead([spec({...api, paths})], "List Labels"), undefined);
  const overlap = auth + "\n| labels:read | Read labels only. |";
  assert.equal(resolveFirstRead([spec({...api, tags:[{name:"Authorization",description:overlap}]})], "List Labels"), undefined);
});

test("a provider manual can bind a named scope directly to one read", () => {
  const page = parseDoc(base + "/methods", '<h2 id="labels">List Labels</h2><p>GET /v1/labels requires the labels.read scope.</p>' +
    '<h2 id="tasks">List Tasks</h2><p>GET /v1/tasks requires the tasks.read scope.</p>', "text/html");
  const read = resolveFirstRead([page], "List Labels")!;
  assert.deepEqual(read.scopes, ["labels.read"]);
  assert.equal(read.permission.url, base + "/methods#labels");
  assert.equal(resolveFirstRead([page], "List Users"), undefined);
});

test("an OpenAPI OAuth requirement preserves AND, alternative grants and endpoint overrides", () => {
  const operation = api.paths[path].get;
  const scheme = {type:"oauth2", flows:{authorizationCode:{scopes: { "items.read": "Read items.", "team.read": "Read team." }}}};
  const withSecurity = (requirement?: unknown) => spec({...api,
    components: {securitySchemes: {OAuth: scheme}},
    security: [{OAuth:["team.read"]}],
    paths: { [path]: {get: {...operation, security: requirement}} },
  });
  assert.deepEqual(resolveFirstRead([withSecurity()], "List Labels")?.scopes, ["team.read"]);
  assert.deepEqual(resolveFirstRead([withSecurity([{OAuth:["items.read","team.read"]}])], "List Labels")?.scopes, ["items.read","team.read"]);
  for (const security of [[], [{OAuth:[]}], [{OAuth:["unknown"]}], [{OAuth:["items.read"]}, {OAuth:["team.read"]}],
    [{OAuth:["items.read"], Key:[]}], [{OAuth:["items.read"]}, {}]])
    assert.equal(resolveFirstRead([withSecurity(security)], "List Labels"), undefined);
});

test("a first-call example may prove zero named scopes only for a specified response field", () => {
  const route = "/v2/collection/personal_info";
  const document = { ...api, info: { title: "Example API", description: "Make Your First API Call:\n```\ncurl -X GET https://api.example.org" + route + "\n```" },
    tags: [{name:"Personal Info", description:"You can access the id on the personal_info route with any access token (no scopes are required)."}],
    paths: { [route]: { get: { summary:"Personal info document", tags:["Personal Info"], operationId:"profile", security:[{OAuth:[]}] } } } };
  const wrapper = parseDoc(base + "/docs", '<redoc spec-url="/spec.json"></redoc>', "text/html");
  const consent = parseDoc(base + "/authorize", "<p>If left blank, the application will request all available scopes.</p>", "text/html");
  const read = resolveFirstRead([spec(document), wrapper, consent])!;
  assert.deepEqual(read.scopes, []);
  assert.equal(read.field, "id");
  assert.equal(read.endpoint.url, base + "/docs#tag/Personal-Info/operation/profile");
  assert.equal(read.permission.url, base + "/docs#tag/Personal-Info");
  assert.equal(read.consentDefault?.url, consent.url);
  assert.equal(resolveFirstRead([spec({...document,tags:[]})]), undefined);
});


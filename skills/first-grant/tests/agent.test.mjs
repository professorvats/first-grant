import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const exec = promisify(execFile);
const cli = fileURLToPath(new URL("../scripts/cli.mjs", import.meta.url));
async function sandbox(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "first-grant-agent-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const run = async (command, arg, env = {}) => {
    const { stdout } = await exec(process.execPath, [cli, command, arg], { cwd: dir, env: { ...process.env, FIRST_GRANT_MEMORY_DIR: path.join(dir, ".first-grant", "agent-memory"), ...env } });
    return JSON.parse(stdout);
  };
  return { dir, run };
}

test("a fresh MCP session resumes a CLI lookup and concurrent notes without the provider service", async t => {
  const { dir, run } = await sandbox(t);
  const question = "Can our private alpha review its delegated scopes?";
  const requests = [];
  const guide = { provider: "Sample", versionId: "example-v1", summary: "Review granted scopes.", nextAction: "Ask the admin.", sources: [{ url: "https://example.org/oauth" }] };
  const api = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    requests.push([req.method, req.url, body]);
    if (req.url === "/api/research") {
      res.write(JSON.stringify({type:"progress", message:"Looking up Sample"}) + "\n");
      res.end(JSON.stringify({type:"complete", versionId: guide.versionId}) + "\n");
    } else res.end(JSON.stringify({guide}));
  }).listen(0, "127.0.0.1");
  await once(api, "listening");
  const base = "http://127.0.0.1:" + api.address().port;
  let found;
  try {
    found = await run("lookup", JSON.stringify({ provider: "Sample", question }), { FIRST_GRANT_URL: base });
  } finally {
    await new Promise(resolve => api.close(resolve));
  }
  assert.deepEqual(requests, [["POST", "/api/research", '{"query":"Sample"}'], ["GET", "/api/guides/example-v1", ""]]);
  assert.equal(found.guideUrl, base + "/?guide=example-v1");

  const config = (await run("config", dir)).mcpServers["first-grant"];
  const startClient = async () => {
    const client = new Client({ name: "integration-test", version: "1" });
    await client.connect(new StdioClientTransport(config));
    return client;
  };
  const call = async (client, name, args) => {
    const response = await client.callTool({ name: "first_grant_" + name, arguments: args });
    assert.ok(!response.isError, response.content[0].text);
    return JSON.parse(response.content[0].text);
  };
  const first = await startClient();
  let notes;
  try {
    assert.deepEqual((await first.listTools()).tools.map(tool => tool.name).sort(),
      ["first_grant_lookup", "first_grant_read", "first_grant_recall", "first_grant_remember"]);
    notes = await Promise.all(["Request approval", "Confirm pilot date"].map(nextAction => call(first, "remember", {
      question, answer: "Waiting for workspace approval.", relatedId: found.id, status: "blocked", nextAction,
    })));
  } finally {
    await first.close();
  }
  const second = await startClient();
  try {
    const matches = await call(second, "recall", { query: "workspace approval" });
    assert.equal(matches.length, 2);
    const thread = await call(second, "read", { id: matches[0].id });
    assert.deepEqual(thread.root.guide, guide);
    assert.equal(thread.root.question, question);
    assert.deepEqual(new Set(thread.updates.map(item => item.id)), new Set(notes.map(note => note.id)));
    assert.equal(thread.updates[0].guideUrl, found.guideUrl);
    const invalid = await second.callTool({name:"first_grant_read", arguments:{id:"../another-project"}});
    assert.ok(invalid.isError);
  } finally {
    await second.close();
  }
  const elsewhere = path.join(dir, "other-project");
  assert.deepEqual(await run("recall", "{}", { FIRST_GRANT_MEMORY_DIR: elsewhere }), []);
  assert.equal((await readdir(config.env.FIRST_GRANT_MEMORY_DIR)).filter(item => item.endsWith(".json")).length, 3);
});

test("standalone questions are searchable without a guide", async t => {
  const { run } = await sandbox(t);
  const note = await run("remember", JSON.stringify({question:"Which milestone comes next?",answer:"Invite the pilot team.",status:"open"}));
  const matches = await run("recall", JSON.stringify({query:"pilot team"}));
  assert.equal(matches[0].id, note.id);
  assert.deepEqual(await run("read", JSON.stringify({id:note.id})), {root:note,updates:[]});
  await assert.rejects(run("remember", JSON.stringify({question:"An update?",answer:"Yes",relatedId:"11111111-1111-4111-8111-111111111111"})), /not found/);
});

test("MCP reports live research before the guide exists, then returns the shareable version", async t => {
  const { dir, run } = await sandbox(t);
  const guide = { provider: "Example", versionId: "example-live", summary: "Connect Example using OAuth." };
  let completeResearch;
  const api = createServer(async (req, res) => {
    if (req.url === "/api/research") {
      for await (const _ of req) { /* consume request */ }
      res.write(JSON.stringify({ type: "progress", message: "Reading official documentation" }) + "\n");
      completeResearch = () => res.end(JSON.stringify({ type: "complete", versionId: guide.versionId }) + "\n");
    } else res.end(JSON.stringify({guide}));
  }).listen(0, "127.0.0.1");
  await once(api, "listening");
  const base = "http://127.0.0.1:" + api.address().port;
  const config = (await run("config", dir, {FIRST_GRANT_URL:base})).mcpServers["first-grant"];
  const client = new Client({name: "live-progress-test", version:"1"});
  try {
    await client.connect(new StdioClientTransport(config));
    const updates = [];
    const response = await client.callTool({ name:"first_grant_lookup", arguments:{provider:"Example",refresh:true} }, undefined, {
      timeout:5000, onprogress: event => { updates.push(event.message); completeResearch(); },
    });
    assert.deepEqual(updates, ["Reading official documentation"]);
    assert.ok(!response.isError, response.content[0].text);
    assert.equal(JSON.parse(response.content[0].text).guideUrl, base + "/?guide=example-live");
  } finally {
    completeResearch?.();
    await client.close();
    api.closeAllConnections();
    await new Promise(resolve => api.close(resolve));
  }
});

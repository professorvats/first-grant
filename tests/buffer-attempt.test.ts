import test from "node:test";
import assert from "node:assert/strict";
import { BufferAttempt, validBufferLink } from "../src/lib/buffer-attempt";
import {
  ConnectionWatchController,
  type WatchEnvironment,
  type TicketInputs,
} from "../src/lib/connection-watch";
import type { ConnectionCheckResult } from "../src/lib/connection-check";

const version = "buffer-fixture-v1";
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
const href = "https://connect.composio.dev/link/fixture-token";
const ticket = "h.opaque-fixture-token";
const expiresAt = new Date(Date.now() + 30 * 60000).toISOString();
function setup(t: import("node:test").TestContext) {
  const saved = new Map<string, string>();
  t.mock.method(globalThis, "fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    starts.push(body);
    return Response.json({
      versionId: version,
      message: "Fixture response",
      ...answer,
    });
  });
  const prev = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, v: string) => saved.set(key, v),
      removeItem: (key: string) => saved.delete(key),
    },
  });
  t.after(() => {
    if (prev) Object.defineProperty(globalThis, "sessionStorage", prev);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  });
  let answer: Record<string, unknown> = {};
  const starts: {
    action: string;
    attemptId: string;
    apiKey?: string;
    authConfigId?: string;
  }[] = [];
  const reads: TicketInputs[] = [];
  let proof: string | null = null;
  const io: WatchEnvironment = {
    now: Date.now,
    visible: () => true,
    later: () => 1,
    clear() {},
    readReceipt: () => proof,
    writeReceipt: (at) => {
      proof = at;
    },
    check() {
      throw Error("Manual check unexpected");
    },
    checkTicket(input) {
      reads.push({ ...input });
      return new Promise<ConnectionCheckResult>(() => {});
    },
  };
  function mount() {
    const watch = new ConnectionWatchController(version, io);
    const buffer = new BufferAttempt(version, watch);
    watch.setArmed(true);
    buffer.setArmed(true);
    return { watch, buffer };
  }
  return {
    mount,
    saved,
    starts,
    reads,
    setAnswer: (a: Record<string, unknown>) => {
      answer = a;
    },
    setProof: (p: string) => {
      proof = p;
    },
  };
}
test("hosted start is explicit and single-shot; a restored ticket only checks", async (t) => {
  const x = setup(t);
  const { buffer, watch } = x.mount();
  x.setAnswer({
    status: "started",
    mode: "hosted",
    redirectUrl: href,
    ticket,
    expiresAt,
  });
  assert.equal(x.starts.length, 0);
  buffer.run();
  buffer.run();
  await flush();
  assert.equal(x.starts.length, 1);
  assert.equal(buffer.snapshot().href, href);
  assert.equal(x.reads.length, 1);
  watch.setArmed(false);
  buffer.suspend();
  const returned = x.mount();
  await flush();
  assert.equal(returned.buffer.snapshot().href, href);
  assert.deepEqual(x.reads.at(-1), { ticket, apiKey: "" });
  assert.equal(x.starts.length, 1);
  returned.buffer.run();
  assert.equal(x.starts.length, 1);
  returned.watch.setArmed(false);
  returned.buffer.suspend();
  x.setProof(new Date().toISOString());
  const verified = x.mount();
  verified.buffer.run();
  assert.equal(x.starts.length, 1);
  assert.equal(x.saved.size, 0);
});
test("personal config selection and ticket recovery reuse the attempt and never persist the key", async (t) => {
  const x = setup(t);
  const { buffer, watch } = x.mount();
  x.setAnswer({ status: "project" });
  buffer.run();
  await flush();
  assert.equal(buffer.snapshot().stage, "project");
  const attempt = x.starts[0].attemptId;
  const apiKey = "fixture-private-project-key";
  x.setAnswer({
    status: "choose",
    configs: [
      { id: "ac_alpha", name: "Team A" },
      { id: "ac_beta", name: "Team B" },
    ],
  });
  buffer.submitKey(apiKey);
  await flush();
  assert.equal(buffer.snapshot().stage, "choose");
  x.setAnswer({
    status: "started",
    mode: "personal",
    redirectUrl: href,
    ticket,
    expiresAt,
  });
  buffer.select("ac_beta");
  await flush();
  assert.equal(x.starts.at(-1)?.authConfigId, "ac_beta");
  assert.ok(x.starts.every((x) => x.attemptId === attempt));
  assert.ok([...x.saved.values()].every((v) => !v.includes(apiKey)));
  watch.setArmed(false);
  buffer.suspend();
  const restored = x.mount();
  assert.equal(restored.buffer.snapshot().stage, "resume");
  assert.equal(x.starts.length, 3);
  assert.equal(x.reads.length, 1);
  restored.buffer.submitKey(apiKey);
  await flush();
  assert.equal(restored.buffer.snapshot().href, href);
  assert.deepEqual(x.reads.at(-1), { ticket, apiKey });
  assert.equal(x.starts.length, 3);
});
test("unknown personal write cannot be replayed with a different project", async (t) => {
  const x = setup(t);
  const { buffer } = x.mount();
  x.setAnswer({ status: "project" });
  buffer.run();
  await flush();
  x.setAnswer({ status: "uncertain" });
  buffer.submitKey("fixture-private");
  await flush();
  assert.equal(buffer.snapshot().stage, "uncertain");
  const restored = x.mount().buffer;
  restored.run();
  restored.retry();
  restored.submitKey("unrelated-project");
  await flush();
  assert.equal(x.starts.length, 2);
  assert.equal(restored.snapshot().stage, "uncertain");
});
test("only an official unchanged Composio link can be displayed", () => {
  assert.equal(validBufferLink(href), true);
  for (const bad of [
    "https://other.example/link/secret",
    "https://user@connect.composio.dev/link/test",
    "https://connect.composio.dev/link/a?key=b",
    "https://connect.composio.dev/link/a#fragment",
    "https://connect.composio.dev/link/a/path",
    "javascript:alert(1)",
  ])
    assert.equal(validBufferLink(bad), false);
});

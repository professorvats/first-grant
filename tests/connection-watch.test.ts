import assert from "node:assert/strict";
import test from "node:test";
import type { ConnectionCheckResult } from "../src/lib/connection-check";
import {
  ConnectionWatchController,
  type ConnectionInputs,
  type WatchEnvironment,
} from "../src/lib/connection-watch";

const version = "composio-example-v1";
const at = "2026-12-05T00:00:00.000Z";
const fields = {
  accountId: "ca_fixture",
  userId: "test-owner",
  apiKey: "fixture-project-key",
};
const cleared = { accountId: "", userId: "", apiKey: "" };
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

function sandbox() {
  let now = 0;
  let counter = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  const calls: {
    input: ConnectionInputs;
    signal: AbortSignal;
    finish: (
      status: ConnectionCheckResult["status"],
      wrongGuide?: boolean,
    ) => void;
  }[] = [];
  const browser = { visible: true, saved: null as string | null };
  const io: WatchEnvironment = {
    now: () => now,
    visible: () => browser.visible,
    later(run, delay) {
      timers.set(++counter, { at: now + delay, run });
      return counter;
    },
    clear(id) {
      timers.delete(id);
    },
    readReceipt: () => browser.saved,
    writeReceipt(value) {
      browser.saved = value;
    },
    check(input, signal) {
      return new Promise((resolve) => {
        calls.push({
          input,
          signal,
          finish(status, wrongGuide) {
            resolve({
              versionId: wrongGuide ? "other-guide" : version,
              status,
              message: "Test " + status,
              checkedAt: at,
            });
          },
        });
      });
    },
  };
  const watch = new ConnectionWatchController(version, io);
  function tick(ms: number) {
    now += ms;
    for (const [id, item] of [...timers]) {
      if (timers.has(id) && item.at <= now) {
        timers.delete(id);
        item.run();
      }
    }
  }
  return { watch, calls, browser, timers, io, tick };
}

test("opt-in watch polls with backoff, stores only verified time and clears live credentials", async () => {
  const { watch, calls, browser, tick, timers, io } = sandbox();
  watch.start(fields);
  assert.equal(calls.length, 0);
  watch.setArmed(true);
  assert.equal(calls.length, 0);
  watch.start(fields);
  watch.start(fields);
  watch.wake();
  assert.equal(calls.length, 1);
  const held = calls[0].input;
  assert.deepEqual(held, fields);
  calls[0].finish("pending");
  await flush();
  assert.equal(watch.snapshot().phase, "pending");
  assert.equal(browser.saved, null);
  tick(2999);
  assert.equal(calls.length, 1);
  tick(1);
  assert.equal(calls.length, 2);
  calls[1].finish("retry");
  await flush();
  assert.equal(watch.snapshot().watching, true);
  tick(5999);
  assert.equal(calls.length, 2);
  tick(1);
  assert.equal(calls.length, 3);
  calls[2].finish("verified");
  await flush();
  assert.equal(watch.snapshot().phase, "verified");
  assert.equal(watch.snapshot().watching, false);
  assert.equal(browser.saved, at);
  assert.deepEqual(held, cleared);
  assert.equal(timers.size, 0);
  const restored = new ConnectionWatchController(version, io);
  restored.setArmed(false);
  assert.equal(restored.snapshot().checkedAt, at);
  restored.reset();
  assert.equal(browser.saved, null);
  assert.equal(restored.snapshot().phase, "idle");
});

test("hidden pages skip reads and refocus checks immediately without duplicate in-flight requests", async () => {
  const { watch, calls, browser, tick } = sandbox();
  watch.setArmed(true);
  watch.start(fields);
  browser.visible = false;
  watch.wake();
  calls[0].finish("pending");
  await flush();
  tick(10000);
  assert.equal(calls.length, 1);
  browser.visible = true;
  watch.wake();
  watch.wake();
  assert.equal(calls.length, 2);
  calls[1].finish("input");
  await flush();
  assert.equal(watch.snapshot().phase, "input");
  assert.equal(watch.snapshot().watching, false);
  assert.equal(browser.saved, null);
  assert.deepEqual(calls[1].input, cleared);
});

test("pausing or leaving discards credentials and a late result cannot replace a newer check", async () => {
  const { watch, calls, browser } = sandbox();
  watch.setArmed(true);
  watch.start(fields);
  watch.setArmed(false);
  assert.equal(calls[0].signal.aborted, true);
  assert.deepEqual(calls[0].input, cleared);
  watch.setArmed(true);
  watch.start({ ...fields, accountId: "ca_next" });
  calls[0].finish("verified");
  await flush();
  assert.equal(watch.snapshot().phase, "checking");
  assert.equal(browser.saved, null);
  calls[1].finish("verified", true);
  await flush();
  assert.equal(watch.snapshot().phase, "retry");
  assert.equal(browser.saved, null);
  watch.pause();
  assert.deepEqual(calls[1].input, cleared);
});

test("the five-minute cutoff aborts a hidden or stalled check and leaves it retryable", async () => {
  const { watch, calls, browser, tick, timers } = sandbox();
  watch.setArmed(true);
  watch.start(fields);
  browser.visible = false;
  tick(300_000);
  calls[0].finish("verified");
  await flush();
  assert.equal(watch.snapshot().phase, "paused");
  assert.equal(watch.snapshot().watching, false);
  assert.equal(browser.saved, null);
  assert.deepEqual(calls[0].input, cleared);
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(timers.size, 0);
  browser.visible = true;
  watch.start(fields);
  assert.equal(calls.length, 2);
  watch.reset();
});

test("ticket polling continues in a backgrounded tab past five minutes, then stops at the ticket expiry", async () => {
  const { io, browser, tick } = sandbox();
  browser.visible = false;
  let checked = 0;
  io.checkTicket = async () => {
    checked++;
    return {
      versionId: version,
      status: "pending",
      message: "Awaiting consent.",
      checkedAt: at,
    };
  };
  const watch = new ConnectionWatchController(version, io);
  watch.setArmed(true);
  watch.startTicket({ ticket: "h.fixture", apiKey: "" }, 15 * 60_000);
  await flush();
  assert.equal(checked, 1);
  tick(6 * 60_000);
  await flush();
  assert.equal(checked, 2);
  assert.equal(watch.snapshot().watching, true);
  tick(9 * 60_000);
  await flush();
  assert.equal(checked, 2);
  assert.equal(watch.snapshot().reason, "expired");
  assert.equal(watch.snapshot().watching, false);
  assert.equal(browser.saved, null);
});

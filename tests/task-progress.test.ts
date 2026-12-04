import assert from "node:assert/strict";
import { test } from "node:test";
import {
  initialTaskGroup,
  readProgressSnapshot,
  readTaskStatuses,
  saveProgressSnapshot,
  serializeTaskStatuses,
  subscribeToProgress,
  taskProgressKey,
} from "../src/lib/task-progress";

const steps = ["prepare", "register", "connect", "launch"];

test("legacy progress migrates once into stable guide order, excluding stale step IDs", () => {
  const statuses = readTaskStatuses(
    '["launch","register","deleted","register"]',
    steps,
  );
  assert.deepEqual([...statuses.values()], ["todo", "done", "todo", "done"]);
  assert.equal(
    serializeTaskStatuses(statuses),
    '{"version":2,"inProgress":[],"done":["register","launch"]}',
  );
  statuses.set("register", "in-progress");
  statuses.set("launch", "todo");
  assert.deepEqual(
    [...readTaskStatuses(serializeTaskStatuses(statuses), steps)],
    [...statuses],
  );
  assert.notEqual(
    taskProgressKey("drive-picked-v1"),
    taskProgressKey("drive-all-v1"),
  );
});

test("malformed storage and unknown versions leave every known step available", () => {
  for (const raw of [
    null,
    "",
    "[",
    "4",
    "null",
    '{"version":99}',
    '{"version":2,"inProgress":11,"done":{}}',
  ]) {
    assert.deepEqual(
      [...readTaskStatuses(raw, steps).values()],
      ["todo", "todo", "todo", "todo"],
    );
  }
  assert.deepEqual(
    [
      ...readTaskStatuses(
        '{"version":2,"inProgress":["connect","alien"],"done":["connect",null]}',
        steps,
      ).values(),
    ],
    ["todo", "todo", "done", "todo"],
  );
});

test("mobile opens the active work, pending work or completed work for a returning developer", () => {
  const states = readTaskStatuses(null, ["a", "b"]);
  assert.equal(initialTaskGroup(states), "todo");
  states.set("a", "done");
  assert.equal(initialTaskGroup(states), "todo");
  states.set("b", "in-progress");
  assert.equal(initialTaskGroup(states), "in-progress");
  states.set("b", "done");
  assert.equal(initialTaskGroup(states), "done");
  assert.equal(initialTaskGroup(new Map()), "todo");
});

test("blocked storage keeps moves for this visit and storage events refresh just the affected board", () => {
  const events = new EventTarget();
  const mockWindow = Object.assign(events, {
    localStorage: {
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("blocked");
      },
    },
  });
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    value: mockWindow,
    configurable: true,
  });
  const key = taskProgressKey("storage-test");
  let notifications = 0;
  const stop = subscribeToProgress(key, () => {
    notifications++;
  });
  try {
    assert.equal(readProgressSnapshot(key), null);
    assert.equal(saveProgressSnapshot(key, '["register"]'), false);
    assert.equal(readProgressSnapshot(key), '["register"]');
    assert.equal(notifications, 1);
    events.dispatchEvent(
      Object.assign(new Event("storage"), { key: "another-version" }),
    );
    assert.equal(notifications, 1);
    events.dispatchEvent(Object.assign(new Event("storage"), { key }));
    assert.equal(readProgressSnapshot(key), null);
    assert.equal(notifications, 2);
    stop();
    events.dispatchEvent(Object.assign(new Event("storage"), { key: null }));
    assert.equal(notifications, 2);
  } finally {
    stop();
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

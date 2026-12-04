import assert from "node:assert/strict";
import { test } from "node:test";
import {
  initialTaskGroup,
  moveTask,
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
    '{"version":3,"order":["prepare","register","connect","launch"],"inProgress":[],"done":["register","launch"]}',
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

test("v2 snapshots retain the original guide order in each column", () => {
  const previous =
    '{"version":2,"done":["launch","register"],"inProgress":["connect"]}';
  const states = readTaskStatuses(previous, steps);
  assert.deepEqual(
    [...states],
    [
      ["prepare", "todo"],
      ["register", "done"],
      ["connect", "in-progress"],
      ["launch", "done"],
    ],
  );
  const persisted = serializeTaskStatuses(states);
  assert.equal(
    serializeTaskStatuses(readTaskStatuses(persisted, steps)),
    persisted,
  );
});

test("saved order ignores duplicate and obsolete IDs and appends missing or new steps", () => {
  const states = readTaskStatuses(
    JSON.stringify({
      version: 3,
      order: ["launch", 4, "register", "launch", "obsolete"],
      inProgress: ["prepare", "register"],
      done: ["register", "obsolete"],
    }),
    [...steps, "share"],
  );
  assert.deepEqual(
    [...states],
    [
      ["launch", "todo"],
      ["register", "done"],
      ["prepare", "in-progress"],
      ["connect", "todo"],
      ["share", "todo"],
    ],
  );
  for (const order of [undefined, null, "invalid", {}]) {
    const restored = readTaskStatuses(
      JSON.stringify({ version: 3, order, done: ["launch"] }),
      steps,
    );
    assert.deepEqual([...restored.keys()], steps);
    assert.equal(restored.get("launch"), "done");
  }
});

test("moving tasks within and between columns preserves the other tasks and round-trips", () => {
  const original = readTaskStatuses(
    '{"version":2,"inProgress":["register","launch"]}',
    steps,
  );
  const first = moveTask(original, "connect", "todo", "prepare");
  assert.deepEqual([...original.keys()], steps);
  assert.deepEqual(
    [...first.keys()],
    ["connect", "prepare", "register", "launch"],
  );
  const next = moveTask(first, "prepare", "in-progress", "launch");
  assert.deepEqual(
    [...next],
    [
      ["connect", "todo"],
      ["register", "in-progress"],
      ["prepare", "in-progress"],
      ["launch", "in-progress"],
    ],
  );
  const finished = moveTask(next, "register", "done");
  assert.deepEqual(
    [...finished],
    [
      ["connect", "todo"],
      ["prepare", "in-progress"],
      ["launch", "in-progress"],
      ["register", "done"],
    ],
  );
  assert.deepEqual(
    [...readTaskStatuses(serializeTaskStatuses(finished), steps)],
    [...finished],
  );
});

test("a missing anchor or one in another column appends, and repeated drops are no-ops", () => {
  const states = readTaskStatuses(
    '{"version":2,"inProgress":["register","launch"]}',
    steps,
  );
  for (const before of [undefined, null, "obsolete", "prepare"]) {
    const moved = moveTask(states, "connect", "in-progress", before);
    assert.deepEqual(
      [...moved.keys()],
      ["prepare", "register", "launch", "connect"],
    );
    assert.equal(moved.get("connect"), "in-progress");
    assert.equal(moveTask(moved, "connect", "in-progress", before), moved);
  }
  const appended = moveTask(states, "register", "in-progress");
  assert.deepEqual(
    [...appended.keys()],
    ["prepare", "connect", "launch", "register"],
  );
  assert.equal(moveTask(states, "register", "in-progress", "launch"), states);
  assert.equal(moveTask(states, "prepare", "todo", "connect"), states);
  assert.equal(moveTask(states, "prepare", "todo", "prepare"), states);
  assert.equal(moveTask(states, "removed", "done"), states);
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

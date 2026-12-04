import {
  draftSignature,
  exampleLinearFields,
  hasLinearPreparation,
  linearOverrideKey,
  overrideLinearPreparation,
  saveLinearDraft,
} from "../src/lib/linear-draft-progress";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  initialTaskGroup,
  moveManualTask,
  projectCompletion,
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

test("projected completions keep server evidence fixed and independent of human progress", () => {
  const manual = readTaskStatuses(
    '{"version":3,"order":["register","verified","prepare"],"inProgress":["register"]}',
    ["prepare", "verified", "register"],
  );
  const fixed = new Set(["verified"]);
  const active = projectCompletion(manual, fixed, true);
  assert.equal(active.get("verified"), "done");
  assert.equal(active.get("prepare"), "done");
  assert.equal(active.get("register"), "in-progress");
  assert.equal(
    moveManualTask(manual, fixed, true, "verified", "todo"),
    undefined,
  );
  const human = moveManualTask(manual, fixed, true, "register", "done");
  assert.ok(human);
  assert.equal(human.get("verified"), "todo");
  assert.equal(human.get("prepare"), "todo");
  assert.equal(human.get("register"), "done");
  assert.deepEqual(
    [...projectCompletion(human, fixed, false).values()],
    ["done", "todo", "done"],
  );
});

test("Linear credit requires the checked current seed draft, belongs to this tab, and respects a newer manual move", () => {
  const memory = () => {
    const store = new Map<string, string>();
    return {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
  };
  const storage = memory();
  const current = new EventTarget();
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const tab = Object.assign(current, {
    sessionStorage: memory(),
    localStorage: storage,
  });
  Object.defineProperty(globalThis, "window", {
    value: tab,
    configurable: true,
  });
  try {
    const version = "linear-private-v1";
    // A developer can supply a real draft containing example.org. Only the exact bundled sample is illustrative.
    const fields = { ...exampleLinearFields, appName: "Calendar Partner" };
    const receipt = { signature: draftSignature(fields), manualRevision: null };
    saveLinearDraft(version, { fields, receipt });
    assert.equal(hasLinearPreparation(version), true);
    assert.equal(hasLinearPreparation("linear-public-v1"), false);
    assert.equal(hasLinearPreparation("generated-linear"), false);
    saveLinearDraft(version, { fields: { ...fields, callback: "" }, receipt });
    assert.equal(hasLinearPreparation(version), false);
    saveLinearDraft(version, {
      fields: { ...fields, appName: "  Calendar Partner " },
      receipt,
    });
    assert.equal(hasLinearPreparation(version), true);
    const originalSession = tab.sessionStorage;
    tab.sessionStorage = memory();
    assert.equal(hasLinearPreparation(version), false);
    overrideLinearPreparation(version);
    tab.sessionStorage = originalSession;
    assert.equal(hasLinearPreparation(version), false);
    saveLinearDraft(version, {
      fields: exampleLinearFields,
      receipt: {
        signature: draftSignature(exampleLinearFields),
        manualRevision: storage.getItem(linearOverrideKey(version)),
      },
    });
    assert.equal(hasLinearPreparation(version), false);
    assert.equal(storage.getItem(taskProgressKey(version)), null);
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

export const taskStatuses = ["todo", "in-progress", "done"] as const;
export type TaskStatus = (typeof taskStatuses)[number];
export const statusLabels: Record<TaskStatus, string> = {
  todo: "To do",
  "in-progress": "In progress",
  done: "Done",
};

export function taskProgressKey(versionId: string) {
  return "first-grant:checklist:" + versionId;
}

export function readTaskStatuses(
  raw: string | null,
  stepIds: readonly string[],
): Map<string, TaskStatus> {
  const result = new Map<string, TaskStatus>(stepIds.map((id) => [id, "todo"]));
  if (!raw) return result;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return result;
  }
  // Earlier checklists stored just an array of completed step IDs.
  const legacy = Array.isArray(data);
  if (!legacy && data?.version !== 2 && data?.version !== 3) return result;
  const done: unknown = legacy ? data : data.done;
  const inProgress: unknown = legacy ? undefined : data.inProgress;
  for (const id of Array.isArray(inProgress) ? inProgress : []) {
    if (result.has(id)) result.set(id, "in-progress");
  }
  for (const id of Array.isArray(done) ? done : []) {
    if (result.has(id)) result.set(id, "done");
  }
  if (data.version !== 3 || !Array.isArray(data.order)) return result;

  const ordered = new Map<string, TaskStatus>();
  for (const id of data.order) {
    const status = result.get(id);
    if (status !== undefined) ordered.set(id, status);
  }
  // Any newly added steps follow the saved tasks in their original guide order.
  for (const [id, status] of result) {
    if (!ordered.has(id)) ordered.set(id, status);
  }
  return ordered;
}

export function serializeTaskStatuses(
  statuses: ReadonlyMap<string, TaskStatus>,
) {
  const inProgress: string[] = [];
  const done: string[] = [];
  for (const [id, status] of statuses) {
    if (status === "in-progress") inProgress.push(id);
    if (status === "done") done.push(id);
  }
  return JSON.stringify({
    version: 3,
    order: [...statuses.keys()],
    inProgress,
    done,
  });
}

/** Move a task before a destination-column task, or to the end of that column. */
export function moveTask(
  statuses: Map<string, TaskStatus>,
  stepId: string,
  destination: TaskStatus,
  beforeId?: string | null,
): Map<string, TaskStatus> {
  const current = statuses.get(stepId);
  if (
    current === undefined ||
    beforeId === stepId ||
    !taskStatuses.includes(destination)
  )
    return statuses;

  const before =
    beforeId != null && statuses.get(beforeId) === destination
      ? beforeId
      : undefined;
  if (current === destination) {
    const column = [...statuses]
      .filter(([, status]) => status === destination)
      .map(([id]) => id);
    if (column[column.indexOf(stepId) + 1] === before) return statuses;
  }

  const moved = new Map<string, TaskStatus>();
  for (const [id, status] of statuses) {
    if (id === stepId) continue;
    if (id === before) moved.set(stepId, destination);
    moved.set(id, status);
  }
  if (before === undefined) moved.set(stepId, destination);
  return moved;
}

export function initialTaskGroup(
  statuses: ReadonlyMap<string, TaskStatus>,
): TaskStatus {
  const occupied = new Set(statuses.values());
  if (occupied.has("in-progress")) return "in-progress";
  return occupied.has("todo") || !occupied.size ? "todo" : "done";
}

export function projectCompletion(
  manual: Map<string, TaskStatus>,
  verified: ReadonlySet<string>,
  linearPrepared: boolean,
) {
  const effective = new Map(manual);
  for (const id of effective.keys()) {
    if (verified.has(id) || (linearPrepared && id === "prepare"))
      effective.set(id, "done");
  }
  return effective;
}

/** Save only the human's move and resulting order. Observed completions have separate evidence. */
export function moveManualTask(
  manual: Map<string, TaskStatus>,
  verified: ReadonlySet<string>,
  linearPrepared: boolean,
  stepId: string,
  destination: TaskStatus,
  beforeId?: string | null,
) {
  if (verified.has(stepId)) return;
  const effective = projectCompletion(manual, verified, linearPrepared);
  const moved = moveTask(effective, stepId, destination, beforeId);
  if (moved === effective) return;
  const changedStatus = effective.get(stepId) !== destination;
  return new Map(
    [...moved.keys()].map((id) => [
      id,
      id === stepId && changedStatus ? destination : manual.get(id)!,
    ]),
  );
}

const sessionProgress = new Map<string, string>();
const progressEvent = "first-grant:task-progress";

export function notifyTaskProgress(key: string, destination?: TaskStatus) {
  window.dispatchEvent(
    new CustomEvent(progressEvent, { detail: { key, destination } }),
  );
}

export function readProgressSnapshot(key: string): string | null {
  if (sessionProgress.has(key)) return sessionProgress.get(key)!;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function hasSessionOnlyProgress(key: string) {
  return sessionProgress.has(key);
}

export function saveProgressSnapshot(
  key: string,
  raw: string,
  destination?: TaskStatus,
): boolean {
  let persistent = true;
  try {
    window.localStorage.setItem(key, raw);
    sessionProgress.delete(key);
  } catch {
    sessionProgress.set(key, raw);
    persistent = false;
  }
  notifyTaskProgress(key, destination);
  return persistent;
}

export function subscribeToProgress(
  key: string,
  notify: () => void,
  onMove?: (destination: TaskStatus) => void,
) {
  const fromHere = (event: Event) => {
    const detail = (
      event as CustomEvent<{ key: string; destination?: TaskStatus }>
    ).detail;
    if (detail.key === key) {
      if (detail.destination) onMove?.(detail.destination);
      notify();
    }
  };
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      sessionProgress.delete(key);
      notify();
    }
  };
  window.addEventListener(progressEvent, fromHere);
  window.addEventListener("storage", fromOtherTab);
  return () => {
    window.removeEventListener(progressEvent, fromHere);
    window.removeEventListener("storage", fromOtherTab);
  };
}

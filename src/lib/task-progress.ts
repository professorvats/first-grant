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
  if (!legacy && (!data || data.version !== 2)) return result;
  const done: unknown = legacy ? data : data.done;
  const inProgress: unknown = legacy ? undefined : data.inProgress;
  for (const id of Array.isArray(inProgress) ? inProgress : []) {
    if (result.has(id)) result.set(id, "in-progress");
  }
  for (const id of Array.isArray(done) ? done : []) {
    if (result.has(id)) result.set(id, "done");
  }
  return result;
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
  return JSON.stringify({ version: 2, inProgress, done });
}

export function initialTaskGroup(
  statuses: ReadonlyMap<string, TaskStatus>,
): TaskStatus {
  const occupied = new Set(statuses.values());
  if (occupied.has("in-progress")) return "in-progress";
  return occupied.has("todo") || !occupied.size ? "todo" : "done";
}

const sessionProgress = new Map<string, string>();
const progressEvent = "first-grant:task-progress";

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
  window.dispatchEvent(
    new CustomEvent(progressEvent, { detail: { key, destination } }),
  );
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

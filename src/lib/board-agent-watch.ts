import {
  linearOverrideKey,
  linearSeedDistribution,
} from "./linear-draft-progress";
import {
  notifyTaskProgress,
  readProgressSnapshot,
  taskProgressKey,
} from "./task-progress";

const memory = new Map<string, string>();
const storageKey = (versionId: string) =>
  "first-grant:agent-watch:" + versionId;

function manualRevision(versionId: string) {
  return linearSeedDistribution(versionId)
    ? readProgressSnapshot(linearOverrideKey(versionId))
    : null;
}

/** Watch mode is private to the tab. A manual Linear task move revokes its previous watcher. */
export function isAgentArmed(versionId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const key = storageKey(versionId);
    const raw = memory.get(key) ?? window.sessionStorage.getItem(key);
    if (!raw) return false;
    const state = JSON.parse(raw);
    return (
      state?.armed === true && state.revision === manualRevision(versionId)
    );
  } catch {
    return false;
  }
}

export function setAgentArmed(versionId: string, armed: boolean) {
  const key = storageKey(versionId);
  const raw = JSON.stringify({ armed, revision: manualRevision(versionId) });
  try {
    window.sessionStorage.setItem(key, raw);
    memory.delete(key);
  } catch {
    memory.set(key, raw);
  }
  notifyTaskProgress(taskProgressKey(versionId));
}

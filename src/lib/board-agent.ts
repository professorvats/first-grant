import type { Guide, Step } from "./types";
import {
  readProgressSnapshot,
  saveProgressSnapshot,
  subscribeToProgress,
  type TaskStatus,
} from "./task-progress";

export type AgentCheckKind = "toolkit" | "drive" | "notion" | "registration";

export interface AgentCheckResult {
  status: "verified" | "blocked";
  message: string;
  checkedAt: string;
  url?: string;
  guideLabel?: string;
  handoffUrl?: string;
  handoffLabel?: string;
  handoffStepId?: string;
}

const checks = {
  toolkit: {
    title: "Check who supplies the OAuth app",
    action:
      "Read the current toolkit’s authentication settings and compare them with the directory. Identify the registration route for this integration.",
    doneWhen:
      "The live toolkit confirms the OAuth method and whether Composio supplies the app.",
    blocker:
      "Open the toolkit’s authentication settings and confirm the method and registration owner.",
  },
  drive: {
    title: "Verify the scope for a file read",
    action:
      "Check Google’s live Drive discovery document for the permission this setup option uses with files.get.",
    doneWhen: "The files.get method lists the exact OAuth scope in the guide.",
    blocker:
      "Check the scopes listed under files.get before configuring your client.",
  },
  notion: {
    title: "Check the Notion registration entry",
    action:
      "Open the public developer portal anonymously and check whether it reaches a sign-in screen or registration form.",
    doneWhen:
      "The anonymous check observes the registration form or a sign-in handoff.",
    blocker:
      "Open the developer portal in your own browser and sign in to the workspace that will own the connection.",
  },
  registration: {
    title: "Verify the registration instructions",
    action:
      "Open the official source cited for registration and check that it still contains the guide’s instructions.",
    doneWhen:
      "The relevant registration instructions are found on the current provider page.",
    blocker:
      "Open the cited registration documentation and confirm the settings for your client type.",
  },
} satisfies Record<
  AgentCheckKind,
  Pick<Step, "title" | "action" | "doneWhen" | "blocker">
>;

export function agentCheckFor(
  guide: Guide,
): { kind: AgentCheckKind; step: Step } | null {
  let kind: AgentCheckKind;
  let sourceId: string | undefined;
  if (guide.origin === "library" && guide.slug === "google-drive") {
    kind = "drive";
    sourceId = "discovery";
  } else if (guide.origin === "library" && guide.slug === "notion") {
    kind = "notion";
    sourceId = "portal";
  } else if (guide.origin === "research" && guide.toolkitSlug) {
    kind = "toolkit";
    sourceId = guide.sources.some((s) => s.id === "toolkit")
      ? "toolkit"
      : "directory";
  } else if (guide.origin === "research") {
    kind = "registration";
    const registration = guide.steps.find(
      (s) => s.id === "registration" && s.evidence.kind === "documented",
    );
    sourceId = registration?.evidence.sourceIds[0];
  } else {
    return null;
  }
  if (!sourceId || !guide.sources.some((s) => s.id === sourceId)) return null;
  const info = checks[kind];
  return {
    kind,
    step: {
      id: "agent-check-" + kind,
      phase: "First test",
      owner: "Agent",
      ...info,
      evidence: {
        kind: "unknown",
        text: "Start this check to read the current source.",
        sourceIds: [sourceId],
      },
    },
  };
}

/** Summarize the evidence a guide actually has when a provider check is unavailable. */
export function reviewSavedEvidence(guide: Guide): AgentCheckResult {
  const sources = new Set(guide.sources.map(source => source.id));
  const documented = guide.steps.filter(step =>
    (step.evidence.kind === "documented" || step.evidence.kind === "tested") &&
    step.evidence.sourceIds.some(id => sources.has(id)),
  ).length;
  const coverage = guide.steps.length
    ? documented + " of " + guide.steps.length + " tasks cite supporting evidence."
    : "The saved guide has no documented setup tasks.";
  const open = guide.unknowns[0] || "Confirm the next account step with its owner.";
  return { status: "blocked", checkedAt: new Date().toISOString(),
    message: "Reviewed the saved guide. " + coverage + " " + open };
}

/** The first unfinished guide step is the next handoff; verification never proves a user's private setup. */
export function handoffFor(
  guide: Guide,
  statuses: ReadonlyMap<string, TaskStatus>,
): Step | undefined {
  return guide.steps.find(
    (step) => !step.verifiedByResearch && statuses.get(step.id) !== "done",
  );
}

function runKey(versionId: string) {
  return "first-grant:agent-run:" + versionId;
}
export function readAgentRun(versionId: string) {
  return readProgressSnapshot(runKey(versionId));
}
export function subscribeAgentRun(versionId: string, notify: () => void) {
  return subscribeToProgress(runKey(versionId), notify);
}
function httpsLink(value: unknown): value is string {
  if (typeof value !== "string" || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
}

export function parseAgentRun(raw: string | null): AgentCheckResult | null {
  if (!raw) return null;
  try {
    const result = JSON.parse(raw);
    if (
      (result?.status !== "blocked" && result?.status !== "verified") ||
      typeof result.message !== "string" ||
      !result.message.trim() ||
      typeof result.checkedAt !== "string" ||
      !Number.isFinite(Date.parse(result.checkedAt)) ||
      (result.url !== undefined && !httpsLink(result.url)) ||
      (result.handoffUrl !== undefined && !httpsLink(result.handoffUrl)) ||
      (result.handoffLabel !== undefined &&
        typeof result.handoffLabel !== "string") ||
      (result.handoffStepId !== undefined &&
        typeof result.handoffStepId !== "string")
    )
      return null;
    return result;
  } catch {
    return null;
  }
}

export function savedAgentGuides() {
  const extra: { id: string; label: string }[] = [];
  try {
    const store = window.localStorage;
    const prefix = "first-grant:agent-run:";
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index);
      if (!key?.startsWith(prefix)) continue;
      const id = key.slice(prefix.length);
      const result = parseAgentRun(store.getItem(key));
      if (result && typeof result.guideLabel === "string" && /^[a-zA-Z0-9-]{1,100}$/.test(id)) {
        extra.push({ id, label: result.guideLabel });
      }
    }
  } catch { /* Storage may be unavailable in private contexts. */ }
  return extra;
}

export function saveAgentRun(versionId: string, result: AgentCheckResult, guide?: Pick<Guide, "provider" | "scenario">) {
  // A slower run in another tab must not displace a newer observation.
  const previous = parseAgentRun(readAgentRun(versionId));
  if (previous && Date.parse(previous.checkedAt) > Date.parse(result.checkedAt))
    return;
  saveProgressSnapshot(runKey(versionId), JSON.stringify(guide ? { ...result, guideLabel: guide.provider + " · " + guide.scenario } : result));
}

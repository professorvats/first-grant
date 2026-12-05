"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  ChevronDown,
  LoaderCircle,
} from "lucide-react";
import { Button } from "./ui/button";
import {
  agentCheckFor,
  handoffFor,
  parseAgentRun,
  readAgentRun,
  reviewSavedEvidence,
  saveAgentRun,
  subscribeAgentRun,
  type AgentCheckResult,
} from "@/lib/board-agent";
import { getDirectoryEntry } from "@/lib/directory-search";
import { runLinearPreparation } from "@/lib/board-linear-agent";
import { isAgentArmed, setAgentArmed } from "@/lib/board-agent-watch";
import {
  draftSignature,
  hasLinearPreparation,
  linearOverrideKey,
  linearSeedDistribution,
  readLinearDraft,
} from "@/lib/linear-draft-progress";
import {
  readProgressSnapshot,
  subscribeToProgress,
  taskProgressKey,
  type TaskStatus,
} from "@/lib/task-progress";
import type { Guide, Step } from "@/lib/types";
import styles from "./TaskBoard.module.css";
import { BufferConnection } from "./BufferConnection";
import { ConnectionWatch, type useConnectionWatch } from "./ConnectionWatch";

const empty = () => null;
const linearRunKey = (versionId: string) =>
  "first-grant:linear-agent-run:" + versionId;
type LinearRun = { signature: string; result: AgentCheckResult };

function currentLinearRun(versionId: string, raw: string | null) {
  if (!raw) return null;
  try {
    const { signature, result }: LinearRun = JSON.parse(raw);
    const parsed = parseAgentRun(JSON.stringify(result));
    if (
      !parsed ||
      signature !== draftSignature(readLinearDraft(versionId).fields)
    )
      return null;
    if (parsed.status === "verified") {
      if (!hasLinearPreparation(versionId) || !parsed.handoffUrl) return null;
      const link = new URL(parsed.handoffUrl);
      if (
        link.origin !== "https://linear.app" ||
        link.pathname !== "/settings/api/applications/new"
      )
        return null;
    }
    return JSON.stringify(parsed);
  } catch {
    return null;
  }
}

export function useBoardAgent(guide: Guide) {
  const { versionId } = guide;
  const linear =
    guide.origin === "library" &&
    guide.slug === "linear" &&
    linearSeedDistribution(versionId) === guide.scenarioId;
  const check = useMemo(() => agentCheckFor(guide), [guide]);
  const [running, setRunning] = useState(false);
  const [localRun, setLocalRun] = useState<string | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [versionId],
  );
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!linear) return subscribeAgentRun(versionId, notify);
      const stops = [
        taskProgressKey(versionId),
        linearOverrideKey(versionId),
      ].map((key) => subscribeToProgress(key, notify));
      return () => stops.forEach((stop) => stop());
    },
    [linear, versionId],
  );
  const subscribeWatch = useCallback(
    (notify: () => void) => {
      const stopDraft = subscribeToProgress(taskProgressKey(versionId), notify);
      const stopOverride = linear
        ? subscribeToProgress(linearOverrideKey(versionId), notify)
        : undefined;
      return () => {
        stopDraft();
        stopOverride?.();
      };
    },
    [linear, versionId],
  );
  const readWatch = useCallback(() => {
    if (!isAgentArmed(versionId)) return null;
    return linear ? draftSignature(readLinearDraft(versionId).fields) : "armed";
  }, [linear, versionId]);
  const watchedDraft = useSyncExternalStore(subscribeWatch, readWatch, empty);
  const armed = watchedDraft !== null;
  const snapshot = useCallback(() => {
    if (!linear) return readAgentRun(versionId);
    let raw = localRun;
    if (!raw) {
      try {
        raw = window.sessionStorage.getItem(linearRunKey(versionId));
      } catch {
        /* Tab storage is optional. */
      }
    }
    return currentLinearRun(versionId, raw);
  }, [check, linear, localRun, versionId]);
  const raw = useSyncExternalStore(subscribe, snapshot, empty);
  const result = useMemo(() => parseAgentRun(raw), [raw]);

  const execute = useCallback(async () => {
    if (active.current || !isAgentArmed(versionId)) return;
    if (!linear && !check) {
      saveAgentRun(versionId, reviewSavedEvidence(guide), guide);
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setRunning(true);
    try {
      if (linear) {
        const signature = draftSignature(readLinearDraft(versionId).fields);
        const revision = readProgressSnapshot(linearOverrideKey(versionId));
        const prepared = await runLinearPreparation(
          versionId,
          controller.signal,
        );
        if (
          controller.signal.aborted ||
          !isAgentArmed(versionId) ||
          signature !== draftSignature(readLinearDraft(versionId).fields) ||
          revision !== readProgressSnapshot(linearOverrideKey(versionId))
        )
          return;
        const result: AgentCheckResult = {
          status: prepared.status === "verified" ? "verified" : "blocked",
          message: prepared.message,
          checkedAt: new Date().toISOString(),
          ...(prepared.status === "verified" && {
            url: guide.sources.find((source) => source.id === "schema")?.url,
            handoffStepId: "register",
            handoffUrl: prepared.url,
            handoffLabel: "Review in Linear",
          }),
        };
        const record = JSON.stringify({
          signature,
          result,
        } satisfies LinearRun);
        // The prefilled URL contains the developer's draft and belongs only to its tab.
        try {
          window.sessionStorage.setItem(linearRunKey(versionId), record);
        } catch {
          /* Keep this visit's result in memory. */
        }
        // Only the outcome is shared with the dashboard. Draft fields and prefilled URLs stay in this tab.
        saveAgentRun(versionId, { status: result.status, checkedAt: result.checkedAt,
          message: result.status === "verified" ? "Linear manifest verified." : "Linear manifest needs attention." }, guide);
        setLocalRun(record);
      } else {
        let outcome: AgentCheckResult | null = null;
        try {
          const response = await fetch(
            "/api/guides/" + encodeURIComponent(versionId) + "/agent",
            {
              method: "POST",
              signal: AbortSignal.any([
                controller.signal,
                AbortSignal.timeout(45000),
              ]),
            },
          );
          if (response.ok) {
            const payload = await response.json();
            if (payload.versionId === versionId)
              outcome = parseAgentRun(JSON.stringify(payload.result));
          }
        } catch {
          /* A failed transport is a retryable observation, never verified work. */
        }
        if (!controller.signal.aborted) {
          saveAgentRun(
            versionId,
            outcome ?? {
              status: "blocked",
              message:
                "The check could not finish. Retry the check or continue with the next task.",
              checkedAt: new Date().toISOString(),
            },
            guide,
          );
        }
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setRunning(false);
      }
    }
  }, [check, guide, linear, versionId]);

  const run = useCallback(() => {
    setAgentArmed(versionId, true);
    return execute();
  }, [versionId, execute]);

  function pause() {
    setAgentArmed(versionId, false);
    active.current?.abort();
    active.current = null;
    setRunning(false);
  }

  // Only local Linear edits can advance without another explicitly requested public lookup.
  useEffect(() => {
    if (!linear || watchedDraft === null || raw || running) return;
    const timer = window.setTimeout(() => {
      if (readWatch() === watchedDraft) void execute();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [linear, watchedDraft, raw, running, readWatch, execute]);

  const runtimeStep = useMemo(() => {
    if (!check) return;
    const existing = guide.steps.find(
      (step) => step.owner === "Agent" && step.title === check.step.title,
    );
    return existing ? { ...check.step, id: existing.id } : check.step;
  }, [guide.steps, check]);
  return {
    linear,
    check,
    runtimeStep,
    running,
    result,
    armed,
    run,
    pause,
    recheck: execute,
  };
}
export type BoardAgentState = ReturnType<typeof useBoardAgent>;

const sourceActions = {
  drive: "Check Drive permission",
  notion: "Check registration portal",
  toolkit: "Check app ownership",
  registration: "Check registration docs",
};

export function setupActionLabel(agent: BoardAgentState, buffer: boolean) {
  if (buffer) return "Prepare test connection";
  if (agent.linear) return "Validate app draft";
  return agent.check ? sourceActions[agent.check.kind] : "Review saved evidence";
}

export function AgentReceipt({ result }: { result: AgentCheckResult }) {
  return (
    <div className={styles.agentReceipt}>
      <time dateTime={result.checkedAt}>
        Checked{" "}
        {new Date(result.checkedAt).toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        })}
      </time>
      {result.url && (
        <a href={result.url} target="_blank" rel="noreferrer">
          View source <ArrowUpRight aria-hidden="true" />
        </a>
      )}
    </div>
  );
}

function configHandoff(
  guide: Guide,
  step: Step | undefined,
  result: AgentCheckResult | null,
) {
  if (
    !guide.toolkitSlug ||
    step?.id !== "auth-config" ||
    result?.status !== "verified"
  )
    return;
  const entry = getDirectoryEntry(guide.toolkitSlug);
  if (!entry || !/managed|custom/i.test(step.title)) return;
  const preferred = ["OAUTH2", "OAUTH1", "DCR_OAUTH", "S2S_OAUTH2"];
  const method =
    preferred.find((value) => entry.managedMethods.includes(value)) ??
    preferred.find((value) => entry.oauthMethods.includes(value));
  if (method !== "OAUTH2" && method !== "OAUTH1") return;
  const protocol = method === "OAUTH2" ? "OAuth 2.0" : "OAuth 1";
  const instruction = entry.managedMethods.includes(method) && !guide.scenarioId.startsWith("own-")
    ? "Select " +
      entry.name +
      ", choose managed " +
      protocol +
      " and select the permissions for your first test."
    : "Select " +
      entry.name +
      ", choose custom " +
      protocol +
      " and copy the callback URL.";
  return {
    href: "https://dashboard.composio.dev/~/project/auth-configs",
    label: "Open Auth Configs",
    instruction,
  };
}

export function BoardAgent({
  guide,
  agent,
  connection,
  statuses,
  onShowStep,
  onConfigure,
  onOpenPortal,
}: {
  guide: Guide;
  agent: BoardAgentState;
  connection: ReturnType<typeof useConnectionWatch>;
  statuses: ReadonlyMap<string, TaskStatus>;
  onShowStep: (id: string) => void;
  onConfigure: () => void;
  onOpenPortal: (stepId: string) => void;
}) {
  const { check, linear, result, running } = agent;
  const needsFields = linear && result?.status === "blocked";
  const next = needsFields
    ? guide.steps.find((step) => step.id === "prepare")
    : handoffFor(guide, statuses);
  const showResult = !running && (result || agent.armed);
  const canPause = agent.armed && (linear || connection.supported);
  const bufferPrimary = !!connection.buffer && agent.armed && !connection.verified && connection.bufferUi.stage !== "manual";
  const observingConsent = next && next.id === connection.stepId && connection.watching;
  const config = configHandoff(guide, next, result);
  const direct =
    config ??
    (next &&
    result &&
    next.id === result.handoffStepId &&
    result.handoffUrl &&
    result.handoffLabel
      ? { href: result.handoffUrl, label: result.handoffLabel }
      : undefined);
  const preparingDraft = linear && next?.id === "prepare";
  const instruction = preparingDraft
    ? "Enter your app name, developer name, homepage and OAuth callback in Configuration."
    : (config?.instruction ??
      next?.action.split(/(?<=[.!?])\s+(?=[A-Z])/)[0] ??
      next?.title);
  const intro = linear
    ? "Validate the current app manifest and prepare the registration form."
    : check
      ? check.step.action
      : "Prepare a handoff from the saved evidence, open questions and unfinished tasks.";
  const owner = preparingDraft ? "Developer" : next?.owner;
  let title = linear ? "App registration draft" : check ? "Provider check" : "Evidence review";
  let summary = intro;
  if (connection.verified) {
    title = "Test connection verified";
    summary = connection.message;
  } else if (connection.buffer && !agent.armed) {
    title = "Connect a Buffer test account";
    summary = "Prepare or resume a test connection in Composio. You’ll review Buffer’s consent screen in a new tab.";
  } else if (bufferPrimary) {
    const stage = connection.bufferUi.stage;
    title = stage === "project" || stage === "choose" ? "Connect your Composio project" :
      stage === "resume" ? "Resume your Buffer test" : stage === "uncertain" ? "Check the previous attempt" : "Connect a Buffer test account";
    summary = connection.bufferUi.message || "Prepare a sign-in link for a test account. Consent happens in a new tab.";
  } else if (connection.watching) {
    title = "Watching test connection";
    summary = connection.message;
  } else if (connection.phase === "input" || connection.phase === "paused") {
    title = connection.phase === "input" ? "Check your connection details" : "Connection check paused";
    summary = connection.message;
  } else if (running) {
    title = "Checking…";
    summary = linear ? "Validating your current draft." : check?.step.title ?? intro;
  } else if (result) {
    title = !check && !linear ? "Evidence handoff ready" : result.status === "verified" ? "Check complete" : "Needs attention";
    summary = result.message;

  }

  return (
    <div className={styles.agent} data-agent-run>
      <div className={styles.agentRow}>
        <span className={styles.agentIcon}>
          <Bot aria-hidden="true" />
        </span>
        <div className={styles.agentMain} aria-live="polite" aria-atomic="true">
          <strong>{title}</strong>
          <p>{summary}</p>
        </div>
        <Button
          variant={showResult ? "outline" : "default"}
          type="button"
          size="sm"
          onClick={() => canPause ? agent.pause() : void agent.run()}
          disabled={running && !canPause}
          className={styles.runButton}
        >
          {running ? (
            <LoaderCircle
              className="motion-safe:animate-spin"
              aria-hidden="true"
            />
          ) : (
            <Bot aria-hidden="true" />
          )}
          {canPause ? "Pause checks" : running ? "Checking…" : setupActionLabel(agent, !!connection.buffer)}
        </Button>
      </div>
      {bufferPrimary && <BufferConnection watch={connection} />}
      <div className={styles.agentResult}>
        {!bufferPrimary && <div className={styles.agentHandoff}>
          <p>
            {next ? (
              <>
                <span>{owner} up next</span>
                {observingConsent ? next.title : instruction}
                {guide.origin === "research" && <small>Done when: {next.doneWhen}</small>}
              </>
            ) : guide.steps.length ? (
              "All guide tasks are complete."
            ) : (
              "See Setup details for the open questions."
            )}
          </p>
          {next && !observingConsent &&
            (direct ? (
              <div className={styles.handoffActions}>
                <Button size="sm" asChild>
                  <a href={direct.href} target="_blank" rel="noreferrer" onClick={() => {
                    if (agent.armed) onOpenPortal(next.id);
                  }}>
                    {direct.label}
                    <ArrowUpRight />
                  </a>
                </Button>
                {agent.armed && statuses.get(next.id) === "in-progress" && (
                  <Button size="sm" variant="ghost" onClick={() => onShowStep(next.id)}>Review completion</Button>
                )}
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  preparingDraft ? onConfigure() : onShowStep(next.id)
                }
              >
                {preparingDraft ? "Open configuration" : "Open task"}
                <ArrowRight />
              </Button>
            ))}
        </div>}
        {showResult && result && (
          <details className={styles.agentProof}>
            <summary>
              {connection.phase === "idle" ? "Check details" : "Setup check details"} <ChevronDown size={13} />
            </summary>
            {summary !== result.message && <p>{result.message}</p>}
            <AgentReceipt result={result} />
            {canPause && result.status === "blocked" && !linear && <Button size="sm" variant="outline" onClick={() => void agent.recheck()}>Retry check</Button>}
          </details>
        )}
      </div>
      {connection.supported && (agent.armed || connection.verified) && <ConnectionWatch watch={connection} />}
    </div>
  );
}

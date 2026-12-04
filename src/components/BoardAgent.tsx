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
  saveAgentRun,
  subscribeAgentRun,
  type AgentCheckResult,
} from "@/lib/board-agent";
import { getDirectoryEntry } from "@/lib/directory-search";
import { runLinearPreparation } from "@/lib/board-linear-agent";
import {
  draftSignature,
  hasLinearPreparation,
  linearOverrideKey,
  linearSeedDistribution,
  readLinearDraft,
} from "@/lib/linear-draft-progress";
import {
  subscribeToProgress,
  taskProgressKey,
  type TaskStatus,
} from "@/lib/task-progress";
import type { Guide, Step } from "@/lib/types";
import styles from "./TaskBoard.module.css";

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
  const [handoffOnly, setHandoffOnly] = useState(false);
  const [localRun, setLocalRun] = useState<string | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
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
  const snapshot = useCallback(() => {
    if (!linear) return check ? readAgentRun(versionId) : null;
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

  async function run() {
    if (active.current) return;
    if (!linear && !check) {
      setHandoffOnly(true);
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setRunning(true);
    try {
      if (linear) {
        const signature = draftSignature(readLinearDraft(versionId).fields);
        const prepared = await runLinearPreparation(versionId);
        if (controller.signal.aborted) return;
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
                "The check could not finish. Retry the agent or continue with the next task.",
              checkedAt: new Date().toISOString(),
            },
          );
        }
      }
    } finally {
      if (!controller.signal.aborted) setRunning(false);
      if (active.current === controller) active.current = null;
    }
  }
  const runtimeStep = useMemo(() => {
    if (!check) return;
    const existing = guide.steps.find(
      (step) => step.owner === "Agent" && step.title === check.step.title,
    );
    return existing ? { ...check.step, id: existing.id } : check.step;
  }, [guide.steps, check]);
  return { linear, check, runtimeStep, running, result, handoffOnly, run };
}
export type BoardAgentState = ReturnType<typeof useBoardAgent>;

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
  const instruction = entry.managedMethods.includes(method)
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
  statuses,
  onShowStep,
  onConfigure,
}: {
  guide: Guide;
  agent: BoardAgentState;
  statuses: ReadonlyMap<string, TaskStatus>;
  onShowStep: (id: string) => void;
  onConfigure: () => void;
}) {
  const { check, linear, result, running, handoffOnly } = agent;
  const needsFields = linear && result?.status === "blocked";
  const next = needsFields
    ? guide.steps.find((step) => step.id === "prepare")
    : handoffFor(guide, statuses);
  const showResult = !running && (result || handoffOnly);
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
  const instruction = needsFields
    ? "Review your app details in Configuration."
    : (config?.instruction ??
      next?.action.split(/(?<=[.!?])\s+(?=[A-Z])/)[0] ??
      next?.title);
  const intro = linear
    ? "Validate the current app manifest and prepare the registration form."
    : check
      ? check.step.action
      : "This guide has no public check the agent can run. See which setup step needs your account.";
  const owner = needsFields ? "Developer" : next?.owner;

  return (
    <div className={styles.agent} data-agent-run>
      <div className={styles.agentRow}>
        <span className={styles.agentIcon}>
          <Bot aria-hidden="true" />
        </span>
        <div className={styles.agentMain} aria-live="polite" aria-atomic="true">
          <strong>
            {running
              ? "Checking…"
              : result && !running
                ? result.status === "verified"
                  ? "Check complete"
                  : "Needs attention"
                : "Setup agent"}
          </strong>
          <p>
            {running
              ? linear
                ? "Validating your current draft."
                : check?.step.title
              : (result?.message ??
                (handoffOnly
                  ? next
                    ? "This step needs someone with access to your account."
                    : "No unfinished setup step was found."
                  : intro))}
          </p>
        </div>
        <Button
          variant={showResult ? "outline" : "default"}
          type="button"
          size="sm"
          onClick={() => void agent.run()}
          disabled={running}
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
          {running ? "Running…" : "Run agent"}
        </Button>
      </div>
      {showResult && (
        <div className={styles.agentResult}>
          <div className={styles.agentHandoff}>
            <p>
              {next ? (
                <>
                  <span>{owner} up next</span>
                  {instruction}
                </>
              ) : guide.steps.length ? (
                "All guide tasks are complete."
              ) : (
                "See Setup details for the open questions."
              )}
            </p>
            {next &&
              (direct ? (
                <Button size="sm" asChild>
                  <a href={direct.href} target="_blank" rel="noreferrer">
                    {direct.label}
                    <ArrowUpRight />
                  </a>
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    needsFields ? onConfigure() : onShowStep(next.id)
                  }
                >
                  {needsFields ? "Open configuration" : "Open task"}
                  <ArrowRight />
                </Button>
              ))}
          </div>
          {result && (
            <details className={styles.agentProof}>
              <summary>
                Check details <ChevronDown size={13} />
              </summary>
              <AgentReceipt result={result} />
            </details>
          )}
        </div>
      )}
    </div>
  );
}

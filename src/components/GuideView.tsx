"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  Gauge,
  Link2,
  RefreshCw,
  Timer,
} from "lucide-react";
import type { Finding, Guide, ProviderResult, Source, Step } from "@/lib/types";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "./ui/accordion";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "./ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import LinearManifest from "./LinearManifest";
import { linearSeedDistribution } from "../lib/linear-draft-progress";
import { RegistrationOptions } from "./OAuthProcess";
import { ProviderMark } from "./ProviderMark";
import { TaskAdvance, TaskBoard, useTaskProgress } from "./TaskBoard";
import { AgentReceipt, useBoardAgent } from "./BoardAgent";
import { ConnectionWatch, useConnectionWatch } from "./ConnectionWatch";
import styles from "./GuideView.module.css";

type GuideProps = {
  guide: Guide;
  scenarios: ProviderResult["scenarios"];
  onOpenGuide: (id: string) => void;
  takeRequestedRun?: (id: string) => boolean;
  onResearch?: (query: string, scenarioId?: string) => void;
};
const labels: Record<Finding["kind"], string> = {
  tested: "Tested",
  documented: "Documented",
  estimate: "Estimate",
  unknown: "Unconfirmed",
};
const dates = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
function formatDate(value: string) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? dates.format(time) : value;
}

// These summaries preserve the different milestones in the reviewed starter scenarios.
// A new live estimate can cover a narrower submission. Its full conditions belong together.
const waitByVersion: Record<string, string> = {
  "drive-picked-v1": "Minutes, or 2–3 business days for manual brand review",
  "drive-whole-v1": "About 6 weeks for scope review",
  "drive-whole-v2": "About 6 weeks for eligible apps",
  "notion-direct-v1": "No Marketplace wait",
  "notion-marketplace-v1": "5–10 business days for a first reply",
  "notion-marketplace-v2": "5–10 business days for a first reply",
};

function planningFacts(guide: Guide) {
  const difficulty = guide.difficulty.text.split(" · ")[0];
  const difficultyLevel =
    ["Straightforward", "Moderate", "High"].indexOf(difficulty) + 1;
  const effort =
    /^(?:Allow )?(\d+(?:\s*[–-]\s*\d+)?\s+(?:(?:working|business) )?(?:minutes?|hours?|days?|weeks?))\b/i.exec(
      guide.effort.text,
    )?.[1];
  const compact = (finding: Finding) =>
    finding.kind === "unknown" ? "Unconfirmed" : "See details";
  return [
    {
      title: "Difficulty",
      Icon: Gauge,
      level: guide.difficulty.kind === "unknown" ? 0 : difficultyLevel,
      value:
        difficulty.length <= 32 && guide.difficulty.kind !== "unknown"
          ? difficulty
          : compact(guide.difficulty),
      finding: guide.difficulty,
    },
    {
      title: "Setup estimate",
      Icon: Timer,
      value: effort || compact(guide.effort),
      finding: guide.effort,
    },
    {
      title: "Review wait",
      Icon: Clock3,
      value: waitByVersion[guide.versionId] || compact(guide.wait),
      finding: guide.wait,
    },
  ];
}

function Evidence({
  finding,
  sources,
  onSource,
}: {
  finding: Finding;
  sources: Source[];
  onSource: (id: string) => void;
}) {
  return (
    <div className={styles.evidence}>
      <span>{labels[finding.kind]}</span>
      {finding.sourceIds.map((id) => {
        const index = sources.findIndex((source) => source.id === id);
        return index < 0 ? null : (
          <Button
            key={id}
            variant="link"
            size="sm"
            onClick={() => onSource(id)}
            aria-label={`View source ${index + 1}, ${sources[index].title}`}
          >
            [{index + 1}]
          </Button>
        );
      })}
    </div>
  );
}

function ShareGuide({ guide }: { guide: Guide }) {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  useEffect(() => {
    if (fallback) {
      input.current?.focus();
      input.current?.select();
    }
  }, [fallback]);
  async function share() {
    const url = new URL("/", window.location.origin);
    url.searchParams.set("guide", guide.versionId);
    try {
      await navigator.clipboard.writeText(url.href);
      setFallback("");
      setCopied(true);
    } catch {
      setFallback(url.href);
    }
  }
  return (
    <div className={styles.share}>
      <Button
        variant="outline"
        size="sm"
        aria-label="Share guide"
        onClick={share}
      >
        {copied ? <Check /> : <Link2 />}
        <span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
      </Button>
      {fallback && (
        <Label className={styles.linkField}>
          Copy guide link
          <Input
            ref={input}
            value={fallback}
            readOnly
            onFocus={(event) => event.currentTarget.select()}
          />
        </Label>
      )}
    </div>
  );
}

function firstStepLink(guide: Guide, step: Step) {
  if (guide.origin === "research" && step.id === "registration") {
    const verified = guide.sources.find(s => s.id === "registration-check");
    if (verified) return { title: "Open app settings", href: verified.url, opensPortal: true };
  }
  if (step.id !== guide.steps[0]?.id) return;
  if (guide.origin === "library" && guide.slug !== "linear") {
    if (step.id === "eligibility") {
      const criteria = guide.sources.find((source) => source.id === "eligible-apps");
      if (criteria) return { title: "Check Drive eligibility", href: criteria.url };
    }
    const notion = guide.slug === "notion";
    const source = guide.sources.find(
      (s) => s.id === (notion ? "portal" : "scopes"),
    );
    if (source)
      return {
        title: notion ? "Open developer portal" : "Review Drive scopes",
        opensPortal: notion,
        href: source.url,
      };
  }
  const linked = guide.sources.find((source) => source.id === "toolkit") ??
    guide.sources.find((source) => step.evidence.sourceIds.includes(source.id));
  if (linked) return { title: "Read setup instructions", href: linked.url };
}

export function GuideView(props: GuideProps) {
  return <GuideDetails key={props.guide.versionId} {...props} />;
}

function GuideDetails({
  guide,
  scenarios,
  onOpenGuide,
  onResearch,
  takeRequestedRun,
}: GuideProps) {
  const [tab, setTab] = useState("tasks");
  const [expandedFact, setExpandedFact] = useState("");
  const [stepId, setStepId] = useState("");
  const [sourceId, setSourceId] = useState("");
  const opener = useRef<HTMLElement | null>(null);
  const movedTask = useRef("");
  const focusTarget = useRef<HTMLElement | null>(null);
  const sourceNodes = useRef(new Map<string, HTMLElement>());
  const configTab = useRef<HTMLButtonElement>(null);
  const boardAgent = useBoardAgent(guide);
  const connection = useConnectionWatch(guide, boardAgent.armed);
  function runAgent() {
    const check = boardAgent.run();
    connection.buffer?.run();
    return check;
  }
  const runRequested = useRef(runAgent);
  useEffect(() => { runRequested.current = runAgent; });
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (takeRequestedRun?.(guide.versionId)) void runRequested.current();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [takeRequestedRun, guide.versionId]);
  const agent = { ...boardAgent, run: runAgent };
  const { statuses, setStatus } = useTaskProgress(guide, undefined, connection.verified ? connection.stepId : undefined);
  const portal = useRef<{stepId: string; left: boolean} | null>(null);
  function startPortal(stepId: string) {
    if (!agent.armed || statuses.get(stepId) === "done") return;
    portal.current = { stepId, left: false };
    if (statuses.get(stepId) === "todo") setStatus(stepId, "in-progress");
  }
  useEffect(() => {
    if (!agent.armed) {
      portal.current = null;
      return;
    }
    function leave() {
      if (portal.current) portal.current.left = true;
    }
    function returned() {
      const handoff = portal.current;
      if (!handoff?.left || document.hidden) return;
      portal.current = null;
      if (statuses.get(handoff.stepId) === "done" ||
        (connection.watching && handoff.stepId === connection.stepId)) return;
      // Returning opens the private completion criterion. Only its owner can attest to it.
      movedTask.current = "";
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      focusTarget.current = null;
      setTab("tasks");
      setStepId(handoff.stepId);
    }
    function visibility() { if (document.hidden) leave(); else returned(); }
    window.addEventListener("blur", leave);
    window.addEventListener("focus", returned);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", returned);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [agent.armed, statuses, connection.watching, connection.stepId]);
  const runtimeTask = !!agent.runtimeStep && agent.runtimeStep.id === stepId;
  const step = runtimeTask ? agent.runtimeStep : guide.steps.find((item) => item.id === stepId);
  const action = !runtimeTask && step && firstStepLink(guide, step);
  const connectionTask = !!step && step.id === connection.stepId;
  const verifiedTask = runtimeTask ? !agent.running && agent.result?.status === "verified"
    : (connectionTask && connection.verified) || (guide.origin === "research" && step?.verifiedByResearch === true);
  const distribution = guide.origin === "library" && guide.slug === "linear" && linearSeedDistribution(guide.versionId);
  const hasManifest = distribution && distribution === guide.scenarioId;
  const currentOption = scenarios.some(item => item.versionId === guide.versionId);
  const variants = currentOption ? scenarios : [];
  const latestOption = !currentOption && scenarios.find(item => item.id === guide.scenarioId);
  const facts = planningFacts(guide);

  function changeTab(value: string) {
    setTab(value);
    setSourceId("");
  }
  function openTask(id: string) {
    movedTask.current = "";
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    focusTarget.current = null;
    setStepId(id);
  }
  function focusSource(id: string) {
    const node = sourceNodes.current.get(id);
    if (node) {
      node.focus({ preventScroll: true });
      node.scrollIntoView({ block: "nearest" });
    }
  }
  function showSource(id: string) {
    setSourceId(id);
    setTab("sources");
    if (stepId) {
      focusTarget.current = sourceNodes.current.get(id) ?? null;
      setStepId("");
    }
    requestAnimationFrame(() => focusSource(id));
  }

  return (
    <article className={styles.guide}>
      <header className={styles.header}>
        <div className={styles.identity}>
          <ProviderMark name={guide.provider} slug={guide.slug} />
          <h1>
            {guide.provider}
            <span className={styles.guideSuffix}> OAuth guide</span>
          </h1>
        </div>
        <ShareGuide guide={guide} />
      </header>
      <div className={styles.scenario}>
        {variants.length > 1 ? (
          <>
            <span>Setup option</span>
            <Select value={guide.versionId} onValueChange={onOpenGuide}>
              <SelectTrigger
                className={styles.scenarioSelect}
                aria-label="Setup option"
              >
                <SelectValue>{guide.scenario}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {variants.map((s) => (
                  <SelectItem value={s.versionId} key={s.versionId}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        ) : (
          <><span>{guide.scenario}</span>
            {!currentOption && scenarios[0] && <Button size="sm" variant="link"
              onClick={() => onOpenGuide((latestOption || scenarios[0]).versionId)}>Open current guide</Button>}
          </>
        )}
      </div>
      <div className={styles.glance} aria-label="Setup and approval overview">
        {facts.map(({ title, value, Icon, level, finding }) => (
          <Button
            variant="ghost"
            type="button"
            key={title}
            aria-label={title + ", " + value + ". Show assumptions and evidence"}
            aria-expanded={expandedFact === title}
            onClick={() => setExpandedFact(expandedFact === title ? "" : title)}
          >
            <span className={styles.factLabel}>
              {level ? (
                <span
                  className={styles.level}
                  aria-hidden="true"
                  data-level={level}
                >
                  {[1, 2, 3].map((segment) => (
                    <i key={segment} data-filled={segment <= level} />
                  ))}
                </span>
              ) : (
                <Icon aria-hidden="true" />
              )}
              {title}
            </span>
            <span className={styles.factValue}>{expandedFact === title ? finding.text : value}</span>
          </Button>
        ))}
      </div>
      {expandedFact && <Evidence finding={facts.find(f => f.title === expandedFact)!.finding}
        sources={guide.sources} onSource={showSource} />}
      <Tabs value={tab} onValueChange={changeTab} className={styles.tabs}>
        <TabsList
          aria-label="Guide sections"
          variant="line"
          className={styles.tabList}
        >
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="details">Setup details</TabsTrigger>
          <TabsTrigger value="sources" aria-label="Sources & evidence">
            Sources <span>{guide.sources.length}</span>
          </TabsTrigger>
          {hasManifest && (
            <TabsTrigger value="configuration" ref={configTab}>
              Configuration
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="tasks" forceMount className={styles.panel}>
          <TaskBoard guide={guide} agent={agent} connection={connection} onOpenPortal={startPortal} onShowStep={openTask} onConfigure={() => {
            changeTab("configuration");
            requestAnimationFrame(() => configTab.current?.focus());
          }} />
          {!guide.steps.length && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => changeTab("details")}
            >
              Review open questions <ChevronRight />
            </Button>
          )}
        </TabsContent>
        <TabsContent value="details" className={styles.panel}>
          <section className={styles.reading}>
            <h2>Setup details</h2>
            <h3>Where to start</h3>
            <p>{guide.nextAction}</p>
            {guide.unknowns.length > 0 && (
              <>
                <h3>Still to confirm</h3>
                <ul>
                  {guide.unknowns.map((question) => (
                    <li key={question}>{question}</li>
                  ))}
                </ul>
              </>
            )}
            {!guide.toolkitSlug && <RegistrationOptions slug={guide.slug} />}
          </section>
        </TabsContent>
        <TabsContent value="sources" forceMount className={styles.panel}>
          <section className={styles.reading}>
            <div className={styles.sourcesHead}>
              <h2>Sources &amp; evidence</h2>
              {onResearch && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    onResearch(
                      guide.researchEntry ?? guide.domain,
                      scenarios.some(
                        (scenario) => scenario.id === guide.scenarioId,
                      )
                        ? guide.scenarioId
                        : undefined,
                    )
                  }
                >
                  <RefreshCw />
                  Research again
                </Button>
              )}
            </div>
            <p className={styles.meta}>
              {guide.origin === "library" ? "Library guide" : "Live research"} ·
              Checked {formatDate(guide.checkedAt)}
              {guide.status === "partial" && " · Partial findings"}
            </p>
            {guide.origin === "research" && guide.researchMethod && (
              <p className={styles.meta}>
                {guide.researchMethod === "model-reviewed"
                  ? "A model reviewer checked the draft against these passages."
                  : "The agent extracted guidance from these passages."}
              </p>
            )}
            <ol className={styles.sources}>
              {guide.sources.map((source, i) => (
                <li
                  key={source.id}
                  tabIndex={-1}
                  data-selected={source.id === sourceId}
                  ref={(node) => {
                    if (node) sourceNodes.current.set(source.id, node);
                    else sourceNodes.current.delete(source.id);
                  }}
                >
                  <span className={styles.sourceNumber}>{i + 1}.</span>
                  <div>
                    <a href={source.url} target="_blank" rel="noreferrer">
                      {source.title} <ArrowUpRight size={14} />
                    </a>
                    <small>
                      {source.section} · {formatDate(source.checkedAt)}
                    </small>
                    <blockquote>{source.excerpt}</blockquote>
                  </div>
                </li>
              ))}
            </ol>
            {!guide.sources.length && (
              <p>
                No source confirmed yet. Try the provider’s official
                documentation URL.
              </p>
            )}
          </section>
        </TabsContent>
        {hasManifest && (
          <TabsContent value="configuration" className={styles.panel}>
            <LinearManifest
              agent={agent}
              onReview={() => startPortal("register")}
              distribution={distribution}
              versionId={guide.versionId}
            />
          </TabsContent>
        )}
      </Tabs>
      <Sheet
        open={!!step}
        onOpenChange={(open) => {
          if (!open) setStepId("");
        }}
      >
        <SheetContent
          className={styles.taskSheet}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const movedButton = movedTask.current
              ? document.querySelector<HTMLElement>(
                  `[data-task-id="${CSS.escape(movedTask.current)}"] [data-task-open]`,
                )
              : null;
            (movedButton ?? focusTarget.current ?? opener.current)?.focus({
              preventScroll: true,
            });
          }}
        >
          {step && (
            <>
              <SheetHeader className={styles.sheetHeader}>
                <SheetTitle>{step.title}</SheetTitle>
                <SheetDescription>
                  {step.phase} · {step.owner}{verifiedTask && " · Verified"}
                </SheetDescription>
              </SheetHeader>
              <div className={styles.sheetBody}>
                <p>{step.action}</p>
                {runtimeTask && connection.buffer && !agent.armed && !connection.verified && (
                  <p>Running the agent also prepares a Buffer test connection. You’ll review consent in a new tab.</p>
                )}
                {connectionTask && (connection.watching || connection.verified) && (
                  <div aria-live="polite">
                    <h3>{connection.verified ? "Connection verified" : "Waiting for consent"}</h3>
                    <p>{connection.message}</p>
                    {connection.checkedAt && <AgentReceipt result={{status: connection.verified ? "verified" : "blocked", message: connection.message, checkedAt: connection.checkedAt}} />}
                  </div>
                )}
                {runtimeTask && (
                  <div aria-live="polite">
                    <h3>{agent.running || agent.result ? "Latest check" : "Ready to check"}</h3>
                    <p>{agent.running ? "Checking the current source…" : agent.result?.message ?? "Run the agent to inspect the current source."}</p>
                    {!agent.running && agent.result && <AgentReceipt result={agent.result} />}
                  </div>
                )}
                {hasManifest && step.id === "prepare" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      focusTarget.current = configTab.current;
                      setStepId("");
                      changeTab("configuration");
                    }}
                  >
                    Prepare configuration
                  </Button>
                ) : (
                  action && (
                    <Button size="sm" variant="outline" asChild>
                      <a href={action.href} target="_blank" rel="noreferrer" onClick={() => {
                        if ("opensPortal" in action && action.opensPortal) startPortal(step.id);
                      }}>
                        {action.title}
                        <ArrowUpRight />
                      </a>
                    </Button>
                  )
                )}
                <h3>Done when</h3>
                <p>{step.doneWhen}</p>
                {connectionTask && agent.armed && !connection.verified && !connection.watching && (
                  <ConnectionWatch watch={connection} />
                )}
                {agent.armed && !connectionTask && statuses.get(step.id) !== "done" && (step.owner === "Developer" || step.owner === "Workspace admin") && (
                  <p className={styles.meta}>This step happens in your account. Your confirmation records it on this board.</p>
                )}
                <Accordion key={step.id} type="multiple" defaultValue={verifiedTask ? ["evidence"] : []} className={styles.taskNotes}>
                  <AccordionItem value="blocker">
                    <AccordionTrigger>
                      <span>
                        <CircleHelp size={15} />
                        I’m blocked
                      </span>
                    </AccordionTrigger>
                    <AccordionContent>{step.blocker}</AccordionContent>
                  </AccordionItem>
                  {!runtimeTask && <AccordionItem value="evidence">
                    <AccordionTrigger>Evidence</AccordionTrigger>
                    <AccordionContent>
                      {step.evidence.text}
                      <Evidence
                        finding={step.evidence}
                        sources={guide.sources}
                        onSource={showSource}
                      />
                    </AccordionContent>
                  </AccordionItem>}
                </Accordion>
              </div>
              {runtimeTask && !agent.running && agent.result?.status !== "verified" && (
                <SheetFooter className={styles.sheetFooter}>
                  <Button onClick={() => {
                    void agent.run();
                    if (connection.buffer) setStepId("");
                  }}>Run agent</Button>
                </SheetFooter>
              )}
              {!verifiedTask && !runtimeTask && !(connectionTask && connection.watching) && !(agent.linear && agent.running && step.id === "prepare") && <SheetFooter className={styles.sheetFooter}>
                <TaskAdvance
                  guide={guide}
                  stepId={step.id}
                  confirmHandoff={agent.armed && !connectionTask && step.owner !== "Agent" && step.owner !== "Provider"}
                  onMoved={() => {
                    movedTask.current = step.id;
                    setStepId("");
                  }}
                />
              </SheetFooter>}
            </>
          )}
        </SheetContent>
      </Sheet>
    </article>
  );
}

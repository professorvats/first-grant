"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCheck,
  CircleHelp,
  Clock3,
  ClipboardList,
  FileText,
  Flag,
  FlaskConical,
  Link2,
  ListChecks,
  RefreshCw,
  ShieldCheck,
  Timer,
} from "lucide-react";
import type { Finding, Guide, ProviderResult, Source, Step } from "@/lib/types";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProviderMark } from "./ProviderMark";
import { RegistrationOptions } from "./OAuthProcess";
import LinearManifest from "./LinearManifest";
import styles from "./GuideView.module.css";

type GuideProps = {
  guide: Guide;
  scenarios: ProviderResult["scenarios"];
  onOpenGuide: (id: string) => void;
  onResearch?: (query: string, scenarioId?: string) => void;
};
const phases: Step["phase"][] = [
  "First test",
  "Customer launch",
  "Marketplace listing",
];
const labels: Record<Finding["kind"], string> = {
  tested: "Tested",
  documented: "Documented",
  estimate: "Estimate",
  unknown: "Unknown",
};

function formatDate(value: string) {
  const instant = Date.parse(value);
  return Number.isFinite(instant)
    ? new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(instant)
    : value;
}

function Evidence({
  finding,
  sources,
  show,
}: {
  finding: Finding;
  sources: Source[];
  show: (id: string) => void;
}) {
  return (
    <div className={styles.evidence}>
      <Badge
        variant="outline"
        data-kind={finding.kind}
        className={styles.evidenceKind}
      >
        {labels[finding.kind]}
      </Badge>
      {finding.sourceIds.map((id) => {
        const index = sources.findIndex((source) => source.id === id);
        if (index < 0) return null;
        return (
          <Button
            type="button"
            key={id}
            onClick={() => show(id)}
            variant="ghost"
            size="sm"
            className={styles.citation}
            aria-label={`View source ${index + 1}, ${sources[index].title}`}
          >
            [{index + 1}]
          </Button>
        );
      })}
    </div>
  );
}

function ChecklistStep({
  step,
  complete,
  toggle,
  evidence,
}: {
  step: Step;
  complete: boolean;
  toggle: () => void;
  evidence: React.ReactNode;
}) {
  return (
    <AccordionItem value={step.id} className={styles.step}>
      <div className={styles.stepRow}>
        <Checkbox
          checked={complete}
          onCheckedChange={toggle}
          aria-label={`Mark ${step.title} complete`}
          className={styles.checkbox}
        />
        <AccordionTrigger className={styles.stepTrigger}>
          <span className={complete ? styles.completeTitle : undefined}>
            {step.title}
          </span>
          <Badge variant="outline" className={styles.owner}>
            {step.owner}
          </Badge>
        </AccordionTrigger>
      </div>
      <AccordionContent className={styles.stepBody}>
        <p>{step.action}</p>
        <div className={styles.doneWhen}>
          <CheckCheck size={16} aria-hidden="true" />
          <div>
            <strong>Done when</strong>
            <p>{step.doneWhen}</p>
          </div>
        </div>
        <p className={styles.stepProof}>{step.evidence.text}</p>
        {evidence}
        <Collapsible className={styles.recovery}>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" size="sm">
              <CircleHelp aria-hidden="true" size={15} />
              I’m blocked
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <p>{step.blocker}</p>
          </CollapsibleContent>
        </Collapsible>
      </AccordionContent>
    </AccordionItem>
  );
}

function nextLink(guide: Guide) {
  if (guide.origin === "library") {
    if (guide.slug === "linear")
      return { title: "Prepare configuration", target: "linear" };
    const id = guide.slug === "notion" ? "portal" : "scopes";
    const source = guide.sources.find((s) => s.id === id);
    if (source)
      return {
        title:
          guide.slug === "notion"
            ? "Open developer portal"
            : "Review Drive scopes",
        href: source.url,
      };
  }
  const first = guide.steps[0];
  const source =
    first &&
    guide.sources.find(
      (s) =>
        first.evidence.sourceIds.includes(s.id) && s.url.startsWith("https://"),
    );
  return source ? { title: "Open setup instructions", href: source.url } : null;
}

export function GuideView(props: GuideProps) {
  return <GuideDetails key={props.guide.versionId} {...props} />;
}

function GuideDetails({
  guide,
  scenarios,
  onOpenGuide,
  onResearch,
}: GuideProps) {
  const [tab, setTab] = useState("checklist");
  const [selectedSource, setSelectedSource] = useState("");
  const [copied, setCopied] = useState(false);
  const [fallbackLink, setFallbackLink] = useState("");
  const [done, setDone] = useState<string[]>([]);
  const [openId, setOpenId] = useState(guide.steps[0]?.id || "");
  const shareInput = useRef<HTMLInputElement>(null);
  const sourceNodes = useRef(new Map<string, HTMLElement>());
  const id = useId();
  const storageKey = "first-grant:checklist:" + guide.versionId;
  const upcoming = guide.steps.find((step) => !done.includes(step.id));
  const finished = guide.steps.length > 0 && !upcoming;
  const action = done.length === 0 ? nextLink(guide) : null;
  const knownVariant = scenarios.some(
    (scenario) => scenario.versionId === guide.versionId,
  );
  const variants = knownVariant
    ? scenarios
    : [
        {
          id: guide.scenarioId,
          label: guide.scenario,
          versionId: guide.versionId,
        },
        ...scenarios,
      ];
  const library = guide.origin === "library";
  const showManifest = library && guide.slug === "linear";

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(
        localStorage.getItem(storageKey) || "[]",
      );
      if (!Array.isArray(saved)) return;
      const ids = guide.steps
        .map((step) => step.id)
        .filter((stepId) => saved.includes(stepId));
      setDone(ids);
      setOpenId(guide.steps.find((step) => !ids.includes(step.id))?.id || "");
    } catch {
      /* An unavailable storage backend only affects persistence. */
    }
  }, [guide.steps, storageKey]);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2600);
    return () => clearTimeout(timer);
  }, [copied]);
  useEffect(() => {
    if (fallbackLink) shareInput.current?.select();
  }, [fallbackLink]);
  useEffect(() => {
    if (tab !== "sources" || !selectedSource) return;
    const frame = window.requestAnimationFrame(() => {
      const source = sourceNodes.current.get(selectedSource);
      source?.focus({ preventScroll: true });
      source?.scrollIntoView({ block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [tab, selectedSource]);

  function showSource(sourceId: string) {
    setSelectedSource(sourceId);
    setTab("sources");
  }
  function toggleDone(stepId: string) {
    const next = done.includes(stepId)
      ? done.filter((i) => i !== stepId)
      : [...done, stepId];
    setDone(next);
    if (openId === stepId && next.includes(stepId)) {
      setOpenId(guide.steps.find((step) => !next.includes(step.id))?.id || "");
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Still usable in this visit. */
    }
  }
  async function share() {
    const url = new URL("/", window.location.origin);
    url.searchParams.set("guide", guide.versionId);
    try {
      await navigator.clipboard.writeText(url.href);
      setFallbackLink("");
      setCopied(true);
    } catch {
      setFallbackLink(url.href);
    }
  }
  function openManifest() {
    setTab("checklist");
    window.requestAnimationFrame(() =>
      document
        .getElementById("linear-manifest")
        ?.scrollIntoView({ block: "start" }),
    );
  }
  function continueSetup() {
    if (!upcoming) return;
    setTab("checklist");
    setOpenId(upcoming.id);
    window.requestAnimationFrame(() =>
      document
        .getElementById(id + "-checklist")
        ?.scrollIntoView({ block: "start" }),
    );
  }
  const metrics = [
    {
      label: "Setup difficulty",
      Icon: ClipboardList,
      finding: guide.difficulty,
    },
    { label: "Hands-on effort", Icon: Timer, finding: guide.effort },
    { label: "External wait", Icon: Clock3, finding: guide.wait },
  ];

  return (
    <article className={styles.guide} aria-labelledby={id + "-title"}>
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <div className={styles.provider}>
            <ProviderMark name={guide.provider} slug={guide.slug} />
            <span>{guide.domain}</span>
          </div>
          <Button
            type="button"
            onClick={share}
            size="sm"
            variant="outline"
            className={styles.shareButton}
          >
            {copied ? (
              <Check aria-hidden="true" />
            ) : (
              <Link2 aria-hidden="true" />
            )}
            <span aria-live="polite">
              {copied ? "Link copied" : "Share guide"}
            </span>
          </Button>
        </div>
        {fallbackLink && (
          <div className={styles.shareFallback}>
            <Label htmlFor={id + "-share"}>Copy this guide link</Label>
            <Input
              ref={shareInput}
              id={id + "-share"}
              readOnly
              value={fallbackLink}
              onFocus={(e) => e.target.select()}
            />
          </div>
        )}
        <h1 id={id + "-title"}>{guide.provider} OAuth guide</h1>
        <p className={styles.summary}>{guide.summary}</p>
        <div className={styles.meta}>
          <span>
            {library ? <BookOpen /> : <FlaskConical />}
            {library ? "Library guide" : "Live research"}
          </span>
          <i aria-hidden="true">·</i>
          <span>
            <ShieldCheck />
            Checked {formatDate(guide.checkedAt)}
          </span>
          {guide.status === "partial" && (
            <Badge variant="outline" className={styles.partial}>
              Partial findings
            </Badge>
          )}
        </div>
      </header>
      <section className={styles.scenarioRow}>
        <Label htmlFor={id + "-scenario"}>Your scenario</Label>
        {variants.length > 1 ? (
          <Select value={guide.versionId} onValueChange={onOpenGuide}>
            <SelectTrigger
              className={styles.scenarioSelect}
              id={id + "-scenario"}
              aria-label="Your scenario"
            >
              <SelectValue>{guide.scenario}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {variants.map((scenario) => (
                <SelectItem key={scenario.versionId} value={scenario.versionId}>
                  {scenario.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span id={id + "-scenario"}>{guide.scenario}</span>
        )}
      </section>
      <Alert className={styles.next}>
        <Flag aria-hidden="true" />
        <AlertTitle>
          {finished ? "Checklist complete" : "Next action"}
        </AlertTitle>
        <AlertDescription>
          <p>
            {finished
              ? "You marked every step complete on this device."
              : done.length && upcoming
                ? upcoming.action
                : guide.nextAction}
          </p>
          {done.length > 0 && upcoming && (
            <Button
              type="button"
              className={styles.configLink}
              size="sm"
              variant="link"
              onClick={continueSetup}
            >
              Continue setup
              <ArrowDown />
            </Button>
          )}
          {action?.href && (
            <a href={action.href} target="_blank" rel="noreferrer">
              {action.title}
              <ArrowUpRight />
            </a>
          )}
          {action?.target === "linear" && (
            <Button
              type="button"
              className={styles.configLink}
              size="sm"
              variant="link"
              onClick={openManifest}
            >
              Prepare configuration
              <ArrowDown />
            </Button>
          )}
        </AlertDescription>
      </Alert>
      <section
        className={styles.metrics}
        aria-label="Setup and approval expectations"
      >
        {metrics.map(({ label, Icon, finding }) => (
          <Card key={label} className={styles.metric}>
            <CardContent className={styles.metricBody}>
              <h2>
                <Icon size={16} aria-hidden="true" />
                {label}
              </h2>
              <p>{finding.text}</p>
              <Evidence
                finding={finding}
                sources={guide.sources}
                show={showSource}
              />
            </CardContent>
          </Card>
        ))}
      </section>
      <RegistrationOptions slug={guide.slug} />
      <Tabs
        value={tab}
        onValueChange={(value) => {
          setSelectedSource("");
          setTab(value);
        }}
        className={styles.tabs}
      >
        <div className={styles.tabRow}>
          <TabsList aria-label="Guide sections" className={styles.tabList}>
            <TabsTrigger value="checklist">
              <ListChecks />
              Setup checklist
            </TabsTrigger>
            <TabsTrigger value="sources">
              <FileText />
              Sources &amp; evidence{" "}
              <span className={styles.tabCount}>{guide.sources.length}</span>
            </TabsTrigger>
          </TabsList>
          {onResearch && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={styles.refresh}
              onClick={() => onResearch(guide.domain, guide.scenarioId)}
            >
              <RefreshCw />
              Research again
            </Button>
          )}
        </div>
        <TabsContent value="checklist" forceMount className={styles.tabContent}>
          <div id={id + "-checklist"} className={styles.sectionHeading}>
            <h2>Setup checklist</h2>
            <span>
              {done.length} of {guide.steps.length} complete
            </span>
          </div>
          {guide.steps.length === 0 && (
            <p className={styles.quiet}>
              The available evidence does not establish a setup flow. Review the
              open questions below.
            </p>
          )}
          {phases.map((phase) => {
            const steps = guide.steps.filter((step) => step.phase === phase);
            if (!steps.length) return null;
            return (
              <div className={styles.phase} key={phase}>
                <h3>{phase}</h3>
                <Accordion
                  type="single"
                  collapsible
                  value={openId}
                  onValueChange={setOpenId}
                  className={styles.steps}
                >
                  {steps.map((step) => (
                    <ChecklistStep
                      key={step.id}
                      step={step}
                      complete={done.includes(step.id)}
                      toggle={() => toggleDone(step.id)}
                      evidence={
                        <Evidence
                          finding={step.evidence}
                          sources={guide.sources}
                          show={showSource}
                        />
                      }
                    />
                  ))}
                </Accordion>
              </div>
            );
          })}
          {guide.steps.length > 0 && (
            <p className={styles.footnote}>
              Checklist progress is saved on this device.
            </p>
          )}
          {showManifest && (
            <LinearManifest
              distribution={
                guide.scenarioId === "public" ? "public" : "private"
              }
            />
          )}
          {guide.unknowns.length > 0 && (
            <Alert className={styles.questions}>
              <CircleHelp />
              <AlertTitle>Still to confirm</AlertTitle>
              <AlertDescription>
                <ul>
                  {guide.unknowns.map((question) => (
                    <li key={question}>{question}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}
        </TabsContent>
        <TabsContent forceMount value="sources" className={styles.tabContent}>
          <div className={styles.sectionHeading}>
            <h2>Sources &amp; evidence</h2>
            <span>
              {guide.sources.length}{" "}
              {guide.sources.length === 1 ? "source" : "sources"}
            </span>
          </div>
          {guide.origin === "research" && (
            <p className={styles.method}>
              {guide.researchMethod === "model-reviewed"
                ? "A model reviewer checked the draft against the cited passages."
                : guide.researchMethod === "extractive"
                  ? "The checklist uses the passages below. Each link identifies who published the guidance."
                  : "The source passages are preserved from an earlier research run."}
            </p>
          )}
          {guide.sources.map((source, index) => (
            <div key={source.id}>
              <article
                tabIndex={-1}
                ref={(node) => {
                  if (node) sourceNodes.current.set(source.id, node);
                  else sourceNodes.current.delete(source.id);
                }}
                className={styles.source}
                data-selected={selectedSource === source.id}
              >
                <span className={styles.sourceNumber}>[{index + 1}]</span>
                <div>
                  <a
                    href={
                      /^https?:\/\//i.test(source.url) ? source.url : undefined
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    {source.title}
                    <ArrowUpRight aria-hidden="true" size={15} />
                  </a>
                  <small>
                    {source.section && source.section + " · "}Checked{" "}
                    {formatDate(source.checkedAt)}
                  </small>
                  <blockquote>{source.excerpt}</blockquote>
                </div>
              </article>
              <Separator />
            </div>
          ))}
          {!guide.sources.length && (
            <p className={styles.quiet}>
              Research has yet to confirm an official source for this scenario.
            </p>
          )}
        </TabsContent>
      </Tabs>
    </article>
  );
}

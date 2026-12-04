"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  Clock3,
  Flag,
  Link2,
  ListChecks,
  RefreshCw,
  ShieldCheck,
  Timer,
} from "lucide-react";
import type { Finding, Guide, ProviderResult, Source, Step } from "@/lib/types";
import LinearManifest from "./LinearManifest";
import { ProviderMark } from "./ProviderMark";
import { ResearchActivity, useGuideResearch } from "./ResearchActivity";

const phases: Step["phase"][] = [
  "First test",
  "Customer launch",
  "Marketplace listing",
];
const names = {
  tested: "Tested",
  documented: "Documented",
  estimate: "Estimate",
  unknown: "Unknown",
};
function readableDate(value: string) {
  const ms = Date.parse(value);
  return Number.isFinite(ms)
    ? new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(ms)
    : value;
}
function Evidence({
  finding,
  sources,
}: {
  finding: Finding;
  sources: Source[];
}) {
  return (
    <span className={"evidence evidence-" + finding.kind}>
      <span className="evidence-label">{names[finding.kind]}</span>
      {finding.sourceIds.map((id) => {
        const index = sources.findIndex((source) => source.id === id);
        if (index === -1) return null;
        return (
          <a
            href={"#source-" + id}
            key={id}
            aria-label={"Source " + (index + 1) + ": " + sources[index].title}
          >
            {index + 1}
          </a>
        );
      })}
    </span>
  );
}

export function GuideView({
  guide,
  scenarios,
}: {
  guide: Guide;
  scenarios: ProviderResult["scenarios"];
}) {
  const router = useRouter();
  const research = useGuideResearch();
  const [copied, setCopied] = useState(false);
  const [copyValue, setCopyValue] = useState("");
  const [done, setDone] = useState<string[]>([]);
  const [openId, setOpenId] = useState(guide.steps[0]?.id || "");
  const [blockerId, setBlockerId] = useState("");
  const storageKey = "first-grant:checklist:" + guide.versionId;
  const variantAvailable = scenarios.some(
    (scenario) => scenario.versionId === guide.versionId,
  );
  const usedSources = guide.sources;
  const starter = guide.origin === "library";
  const firstStep = guide.steps[0];
  const liveSetupSource =
    !starter &&
    firstStep &&
    guide.sources.find(
      (source) =>
        firstStep.evidence.sourceIds.includes(source.id) &&
        /^https:\/\//i.test(source.url),
    );
  const launchSource =
    starter && guide.slug === "notion"
      ? guide.sources.find((source) => source.id === "portal")
      : starter && guide.slug === "google-drive"
        ? guide.sources.find((source) => source.id === "scopes")
        : liveSetupSource;
  const methodNote =
    guide.researchMethod === "model-reviewed"
      ? "Model review. A reviewer checked the draft against passages retrieved from provider documentation."
      : guide.researchMethod === "extractive"
        ? "Source extraction. The researcher matched setup and approval instructions in the retrieved provider pages."
        : "Method unavailable for this older research run. The source passages are preserved below.";
  useEffect(() => {
    try {
      const restored: unknown = JSON.parse(
        window.localStorage.getItem(storageKey) || "[]",
      );
      if (Array.isArray(restored)) {
        const ids = restored.filter(
          (id): id is string =>
            typeof id === "string" &&
            guide.steps.some((step) => step.id === id),
        );
        setDone(ids);
        setOpenId(guide.steps.find((step) => !ids.includes(step.id))?.id || "");
      }
    } catch {
      /* Private browsing can make storage unavailable. */
    }
  }, [guide.steps, storageKey]);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  function toggleDone(id: string) {
    const next = done.includes(id)
      ? done.filter((item) => item !== id)
      : [...done, id];
    setDone(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* The checklist still works for this visit. */
    }
  }
  async function share() {
    const url = new URL(window.location.pathname, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopyValue(url);
    }
  }

  return (
    <main id="main" className="guide-page standard-width">
      <div className="guide-tools">
        <Link href="/#library" className="back-link">
          <ArrowLeft size={15} />
          Guide library
        </Link>
        <button type="button" className="outline-button" onClick={share}>
          {copied ? <Check size={15} /> : <Link2 size={15} />}
          <span aria-live="polite">
            {copied ? "Link copied" : "Share guide"}
          </span>
        </button>
      </div>
      {copyValue && (
        <label className="share-fallback">
          Copy this guide link
          <input
            value={copyValue}
            readOnly
            onFocus={(event) => event.target.select()}
          />
        </label>
      )}
      <header className="guide-heading">
        <div className="guide-provider">
          <ProviderMark name={guide.provider} slug={guide.slug} />
          <div>
            <strong>{guide.provider}</strong>
            <span>{guide.domain}</span>
          </div>
        </div>
        <h1>
          {guide.provider} <em>OAuth guide</em>
        </h1>
        <p>{guide.summary}</p>
        <div className="guide-metadata">
          <span>
            <BookOpen size={14} />
            {guide.origin === "library" ? "Library guide" : "Live research"}
          </span>
          <span>
            <ShieldCheck size={14} />
            Checked {readableDate(guide.checkedAt)}
          </span>
          {guide.status === "partial" && (
            <span className="partial">
              <CircleHelp size={14} />
              Partial findings
            </span>
          )}
        </div>
      </header>
      <div className="scenario-bar">
        <span id="scenario-label">Your scenario</span>
        {scenarios.length > 1 || (!variantAvailable && scenarios.length > 0) ? (
          <div className="select-wrap">
            <select
              id="scenario"
              aria-labelledby="scenario-label"
              value={guide.versionId}
              onChange={(event) =>
                router.push("/g/" + encodeURIComponent(event.target.value))
              }
            >
              {!variantAvailable && (
                <option value={guide.versionId}>{guide.scenario}</option>
              )}
              {scenarios.map((scenario) => (
                <option key={scenario.versionId} value={scenario.versionId}>
                  {scenario.label}
                </option>
              ))}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </div>
        ) : (
          <strong>{guide.scenario}</strong>
        )}
      </div>
      <p className="registration-note">
        This guide assumes you’re registering your own OAuth app.{" "}
        <a
          href="https://docs.composio.dev/toolkits/managed-auth"
          target="_blank"
          rel="noreferrer"
        >
          Check for a managed option
          <ArrowUpRight size={12} />
        </a>
      </p>
      <section className="next-action">
        <div className="next-icon">
          <Flag size={22} strokeWidth={1.7} />
        </div>
        <div>
          <h2>Next action</h2>
          <p>{guide.nextAction}</p>
          {launchSource && (
            <a
              href={launchSource.url}
              className="next-action-link"
              target="_blank"
              rel="noreferrer"
            >
              {guide.slug === "notion"
                ? "Open developer portal"
                : guide.slug === "google-drive"
                  ? "Review Drive scopes"
                  : "Open setup instructions"}
              <ArrowUpRight size={14} />
            </a>
          )}
          {starter && guide.slug === "linear" && (
            <a href="#prepare-linear" className="next-action-link">
              Prepare configuration
              <ArrowDown size={14} />
            </a>
          )}
        </div>
        {guide.steps.length > 0 && (
          <a
            href="#checklist"
            className="next-link"
            aria-label="Go to setup checklist"
          >
            <ArrowDown size={18} />
          </a>
        )}
      </section>
      <div className="overview">
        {[
          {
            label: "Setup difficulty",
            icon: ClipboardList,
            value: guide.difficulty,
          },
          { label: "Hands-on effort", icon: Timer, value: guide.effort },
          { label: "External wait", icon: Clock3, value: guide.wait },
        ].map(({ label, icon: Icon, value }) => (
          <section key={label}>
            <h2>
              <Icon size={16} />
              {label}
            </h2>
            <p>{value.text}</p>
            <Evidence finding={value} sources={usedSources} />
          </section>
        ))}
      </div>
      <div className="guide-columns">
        <div className="guide-body">
          <section id="checklist" className="checklist">
            <div className="section-heading">
              <h2>Setup checklist</h2>
              <span className="meta-count">
                <ListChecks size={16} />
                {done.length} of {guide.steps.length}
              </span>
            </div>
            {guide.steps.length === 0 && (
              <p>
                The available evidence does not establish a setup flow. Review
                the open questions below.
              </p>
            )}
            {phases.map((phase) => {
              const steps = guide.steps.filter((step) => step.phase === phase);
              if (!steps.length) return null;
              return (
                <section className="phase" key={phase}>
                  <h3>{phase}</h3>
                  {steps.map((step) => {
                    const isOpen = openId === step.id;
                    const completed = done.includes(step.id);
                    return (
                      <div
                        className={
                          "step" +
                          (isOpen ? " expanded" : "") +
                          (completed ? " completed" : "")
                        }
                        key={step.id}
                      >
                        <div className="step-top">
                          <label className="step-check">
                            <input
                              type="checkbox"
                              aria-label={"Mark " + step.title + " complete"}
                              checked={completed}
                              onChange={() => toggleDone(step.id)}
                            />
                            <span>{completed && <Check size={13} />}</span>
                          </label>
                          <button
                            type="button"
                            className="step-toggle"
                            onClick={() => setOpenId(isOpen ? "" : step.id)}
                            aria-expanded={isOpen}
                            aria-controls={"step-" + step.id}
                          >
                            <span>{step.title}</span>
                            <small>{step.owner}</small>
                            <ChevronDown size={16} />
                          </button>
                        </div>
                        {isOpen && (
                          <div id={"step-" + step.id} className="step-detail">
                            <p>{step.action}</p>
                            <div className="done-when">
                              <CheckCheck size={17} />
                              <p>
                                <strong>Done when</strong> {step.doneWhen}
                              </p>
                            </div>
                            <p className="step-proof">{step.evidence.text}</p>
                            <Evidence
                              finding={step.evidence}
                              sources={usedSources}
                            />
                            <div className="blocker">
                              <button
                                type="button"
                                className="text-action"
                                onClick={() =>
                                  setBlockerId(
                                    blockerId === step.id ? "" : step.id,
                                  )
                                }
                                aria-expanded={blockerId === step.id}
                              >
                                <CircleHelp size={15} />
                                I’m blocked
                              </button>
                              {blockerId === step.id && <p>{step.blocker}</p>}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </section>
          {guide.slug === "linear" && guide.origin === "library" && (
            <section id="prepare-linear" className="manifest-slot">
              <LinearManifest
                distribution={
                  guide.scenarioId === "public" ? "public" : "private"
                }
              />
            </section>
          )}
          {guide.unknowns.length > 0 && (
            <section id="open-questions" className="open-questions">
              <h2>Still to confirm</h2>
              <ul>
                {guide.unknowns.map((unknown, i) => (
                  <li key={i}>{unknown}</li>
                ))}
              </ul>
            </section>
          )}
          <section id="sources" className="sources">
            <div className="section-heading">
              <h2>Sources &amp; evidence</h2>
              <span className="meta-count">
                {usedSources.length}{" "}
                {usedSources.length === 1 ? "source" : "sources"}
              </span>
            </div>
            {guide.origin === "research" && (
              <p className="method-note">
                <strong>Research method</strong> {methodNote}
              </p>
            )}
            {usedSources.length === 0 && (
              <p>
                Research has yet to confirm a provider source for this scenario.
              </p>
            )}
            {usedSources.map((source, index) => (
              <article
                id={"source-" + source.id}
                className="source"
                key={source.id}
              >
                <span className="source-index">{index + 1}</span>
                <div>
                  <a
                    href={
                      /^https?:\/\//i.test(source.url) ? source.url : undefined
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    {source.title}
                    <ArrowUpRight size={15} />
                  </a>
                  <small>
                    {source.section && source.section + " · "}Checked{" "}
                    {readableDate(source.checkedAt)}
                  </small>
                  <p>{source.excerpt}</p>
                </div>
              </article>
            ))}
          </section>
        </div>
        <aside className="guide-aside">
          <div className="aside-inner">
            <h2>In this guide</h2>
            <a href="#checklist">Setup checklist</a>
            {guide.slug === "linear" && guide.origin === "library" && (
              <a href="#prepare-linear">Prepare configuration</a>
            )}
            {guide.unknowns.length > 0 && (
              <a href="#open-questions">Still to confirm</a>
            )}
            <a href="#sources">Sources &amp; evidence</a>
            <hr />
            <p>
              Your checklist is saved on this device. Shared links open this
              version of the guide.
            </p>
            <button
              type="button"
              onClick={() => void research.run(guide.domain, guide.scenarioId)}
              disabled={research.running}
              className="outline-button small"
            >
              <RefreshCw size={14} />
              Research again
            </button>
            <ResearchActivity research={research} />
          </div>
        </aside>
      </div>
    </main>
  );
}

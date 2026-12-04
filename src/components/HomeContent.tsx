import {
  ArrowRight,
  BookOpen,
  CircleCheck,
  Globe2,
  ListChecks,
} from "lucide-react";
import Link from "next/link";
import { ProviderSearch } from "@/components/ProviderSearch";
import { ProviderMark } from "@/components/ProviderMark";
import type { ProviderResult } from "@/lib/types";

function RouteLines() {
  return (
    <svg
      className="route-lines"
      viewBox="0 0 1200 262"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g fill="none" stroke="currentColor" strokeWidth="1.2">
        <path d="M0 72h46q13 0 21 10l42 52q8 10 21 10h29M0 126h41q10 0 16 7l33 37q8 9 20 9h37M0 193h35q14 0 24 10l22 22q8 8 21 8h22" />
        <path d="M1200 56h-50q-13 0-22 10l-39 43q-8 9-21 9h-23m155-30h-31q-11 0-19 9l-59 67q-7 8-20 8h-35m164 28h-58q-13 0-21 9l-15 16q-8 8-20 8h-16" />
      </g>
      <g fill="var(--hero)" stroke="currentColor" strokeWidth="1.2">
        <circle cx="160" cy="144" r="3.5" />
        <circle cx="148" cy="179" r="3.5" />
        <circle cx="125" cy="233" r="3.5" />
        <circle cx="1044" cy="118" r="3.5" />
        <circle cx="1035" cy="172" r="3.5" />
        <circle cx="1069" cy="233" r="3.5" />
      </g>
    </svg>
  );
}

export function HomeContent({ providers }: { providers: ProviderResult[] }) {
  const guides = providers.filter((provider) => provider.scenarios.length > 0);
  return (
    <main id="main" className="home-main">
      <section className="hero" aria-labelledby="home-title">
        <RouteLines />
        <div className="hero-content">
          <h1 id="home-title">
            Which app should your
            <br />
            <em>users connect?</em>
          </h1>
          <p>
            Open an OAuth guide or research a new app live.
            <br className="wide-only" /> Find the permissions, review timelines,
            and steps to launch.
          </p>
          <ProviderSearch providers={providers} />
        </div>
      </section>
      <section id="library" className="library standard-width">
        <div className="section-heading">
          <h2>Guide library</h2>
          <span className="meta-count">
            <BookOpen size={15} aria-hidden="true" />
            {guides.length}{" "}
            {guides.length === 1 ? "saved guide" : "saved guides"}
          </span>
        </div>
        <div className="provider-list">
          {guides.map((provider) => (
            <Link
              key={provider.slug}
              className="provider-row"
              href={"/g/" + encodeURIComponent(provider.scenarios[0].versionId)}
            >
              <ProviderMark slug={provider.slug} name={provider.name} />
              <div className="provider-text">
                <h3>{provider.name}</h3>
                <p>{provider.description}</p>
              </div>
              <span className="row-guide">
                Open guide <ArrowRight size={16} aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>
      <section
        id="how-it-works"
        className="how standard-width"
        aria-labelledby="how-title"
      >
        <h2 id="how-title">How it works</h2>
        <div className="how-items">
          <div>
            <Globe2 aria-hidden="true" />
            <h3>Choose a provider</h3>
            <p>
              Open a ready guide or enter an app website to start fresh
              research.
            </p>
          </div>
          <div>
            <CircleCheck aria-hidden="true" />
            <h3>Check the evidence</h3>
            <p>
              See what the provider documents, what was tested, and what still
              needs confirmation.
            </p>
          </div>
          <div>
            <ListChecks aria-hidden="true" />
            <h3>Work through setup</h3>
            <p>
              Follow your checklist and share the same scenario and sources with
              your team.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

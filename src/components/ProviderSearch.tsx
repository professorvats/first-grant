"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CornerDownLeft, Search, Telescope } from "lucide-react";
import type { ProviderResult } from "@/lib/types";
import { ProviderMark } from "./ProviderMark";
import { ResearchActivity, useGuideResearch } from "./ResearchActivity";

export function ProviderSearch({ providers }: { providers: ProviderResult[] }) {
  const router = useRouter();
  const research = useGuideResearch();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(0);
  const [remoteMatches, setRemoteMatches] = useState<{
    term: string;
    providers: ProviderResult[];
  } | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trimmed = query.trim();
  const normalized =
    trimmed
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0] || "";
  const localMatches = providers
    .filter(
      (provider) =>
        provider.scenarios.length > 0 &&
        (!normalized ||
          [provider.name, provider.domain, provider.slug].some((value) =>
            value.toLowerCase().includes(normalized),
          )),
    )
    .slice(0, 5);
  const matches =
    remoteMatches?.term === normalized ? remoteMatches.providers : localMatches;
  useEffect(() => {
    if (!open || normalized.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          "/api/providers?q=" + encodeURIComponent(normalized),
          { signal: controller.signal },
        );
        if (!response.ok) return;
        const data = (await response.json()) as { providers: ProviderResult[] };
        if (Array.isArray(data.providers)) {
          setRemoteMatches({
            term: normalized,
            providers: data.providers
              .filter((provider) => provider.scenarios.length > 0)
              .slice(0, 5),
          });
        }
      } catch {
        /* The server-rendered library stays searchable while offline. */
      }
    }, 160);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalized, open]);
  const offerGmail =
    /^(google|google workspace|gmail)$/i.test(trimmed) &&
    !matches.some((provider) => provider.slug === "gmail");
  const researchIndex = matches.length + (offerGmail ? 1 : 0);
  const offerLookup =
    trimmed.length > 0 && !(offerGmail && normalized === "gmail");
  const count = researchIndex + (offerLookup ? 1 : 0);
  const show = open && count > 0 && !research.running;

  useEffect(() => {
    function outside(event: PointerEvent) {
      if (wrapper.current && !wrapper.current.contains(event.target as Node))
        setOpen(false);
    }
    function shortcut(event: globalThis.KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !target.isContentEditable &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
      ) {
        event.preventDefault();
        input.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", shortcut);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", shortcut);
    };
  }, []);

  function select(index: number) {
    const match = matches[index];
    setOpen(false);
    if (match)
      router.push("/g/" + encodeURIComponent(match.scenarios[0].versionId));
    else if (offerGmail && index === matches.length)
      void research.run("https://developers.google.com/workspace/gmail/api");
    else if (trimmed) void research.run(trimmed);
    else input.current?.focus();
  }
  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (count)
        setSelected((current) =>
          open
            ? (current + (event.key === "ArrowDown" ? 1 : -1) + count) % count
            : 0,
        );
    }
  }

  return (
    <div className="search-area" ref={wrapper}>
      <form
        className="search-box"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (research.running) return;
          if (!trimmed && !open) {
            setOpen(true);
            input.current?.focus();
            return;
          }
          select(Math.min(selected, Math.max(count - 1, 0)));
        }}
      >
        <Search
          className="search-icon"
          size={22}
          strokeWidth={1.8}
          aria-hidden="true"
        />
        <input
          ref={input}
          id="provider-search"
          type="text"
          role="combobox"
          aria-label="Provider name or website"
          aria-expanded={show}
          aria-autocomplete="list"
          aria-controls="provider-options"
          aria-activedescendant={
            show ? "provider-option-" + selected : undefined
          }
          autoComplete="off"
          spellCheck={false}
          placeholder="App name or website"
          maxLength={250}
          value={query}
          onFocus={() => {
            if (!research.running) setOpen(true);
          }}
          onKeyDown={onKey}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
            setOpen(true);
          }}
        />
        <button
          type="submit"
          className="primary-button search-submit"
          disabled={research.running}
        >
          <span>Find guide</span>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </form>
      {show && (
        <div className="search-menu">
          <ul
            id="provider-options"
            role="listbox"
            aria-label="Provider suggestions"
          >
            {matches.map((provider, i) => (
              <li
                id={"provider-option-" + i}
                role="option"
                aria-selected={selected === i}
                key={provider.slug}
                onMouseEnter={() => setSelected(i)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(i)}
              >
                <ProviderMark name={provider.name} slug={provider.slug} />
                <span className="option-body">
                  <strong>{provider.name}</strong>
                  <small>{provider.domain}</small>
                </span>
                <span className="option-action">Open guide</span>
                <CornerDownLeft size={14} aria-hidden="true" />
              </li>
            ))}
            {offerGmail && (
              <li
                id={"provider-option-" + matches.length}
                role="option"
                aria-selected={selected === matches.length}
                onMouseEnter={() => setSelected(matches.length)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(matches.length)}
              >
                <span className="research-icon">
                  <Telescope size={19} />
                </span>
                <span className="option-body">
                  <strong>Gmail</strong>
                  <small>Google Workspace · Gmail API</small>
                </span>
                <span className="option-action">Research</span>
                <CornerDownLeft size={14} aria-hidden="true" />
              </li>
            )}
            {offerLookup && (
              <li
                id={"provider-option-" + researchIndex}
                role="option"
                aria-selected={selected === researchIndex}
                onMouseEnter={() => setSelected(researchIndex)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(researchIndex)}
              >
                <span className="research-icon">
                  <Telescope size={19} />
                </span>
                <span className="option-body">
                  <strong>Research “{trimmed}”</strong>
                  <small>Look up official documentation</small>
                </span>
                <CornerDownLeft size={14} aria-hidden="true" />
              </li>
            )}
          </ul>
          {trimmed && (
            <p className="search-tip">
              Similar app names? Enter the provider’s website to choose the
              right one.
            </p>
          )}
        </div>
      )}
      <ResearchActivity research={research} />
    </div>
  );
}

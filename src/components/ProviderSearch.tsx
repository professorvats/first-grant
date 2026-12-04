"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, CornerDownLeft, Radar } from "lucide-react";
import { Button } from "./ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./ui/command";
import { ProviderMark } from "./ProviderMark";
import type { ProviderResult } from "@/lib/types";

type Suggestion = {
  value: string;
  title: string;
  detail: string;
  provider?: ProviderResult;
  query?: string;
};
interface ProviderSearchProps {
  providers: ProviderResult[];
  onOpenGuide: (id: string) => void;
  onResearch: (query: string) => void;
  mode?: "inline" | "dialog";
}

export function ProviderSearch({
  providers,
  onOpenGuide,
  onResearch,
  mode = "inline",
}: ProviderSearchProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(mode === "dialog");
  const [selected, setSelected] = useState("");
  const [remote, setRemote] = useState<{
    term: string;
    providers: ProviderResult[];
  } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trimmed = query.trim();
  const term = trimmed
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];
  const local = providers.filter(
    (provider) =>
      provider.scenarios.length &&
      [provider.name, provider.domain, provider.slug].some((value) =>
        value.toLowerCase().includes(term),
      ),
  );
  const matches = (remote?.term === term ? remote.providers : local).slice(
    0,
    5,
  );
  const known: Suggestion[] = matches.map((provider) => ({
    value: "saved-" + provider.slug,
    title: provider.name,
    detail: provider.domain,
    provider,
  }));
  const live: Suggestion[] = [];
  if (
    /^(google|google workspace|gmail)$/i.test(trimmed) &&
    !matches.some((provider) => provider.name.toLowerCase() === "gmail")
  ) {
    live.push({
      value: "research-gmail",
      title: "Gmail",
      detail: "Google Workspace · Gmail API",
      query: "https://developers.google.com/workspace/gmail/api",
    });
  }
  if (trimmed && !(/^gmail$/i.test(trimmed) && live.length)) {
    live.push({
      value: "research-query",
      title: "Research “" + trimmed + "”",
      detail: "Find official documentation and generate a guide",
      query: trimmed,
    });
  }
  const options = [...known, ...live];
  const expanded = mode === "dialog" || open;

  useEffect(() => {
    if (!expanded || term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          "/api/providers?q=" + encodeURIComponent(term),
          { signal: controller.signal },
        );
        if (!response.ok) return;
        const data = (await response.json()) as { providers: ProviderResult[] };
        if (Array.isArray(data.providers))
          setRemote({
            term,
            providers: data.providers.filter(
              (provider) => provider.scenarios.length,
            ),
          });
      } catch {
        /* Keep the already loaded library available. */
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [expanded, term]);

  useEffect(() => {
    if (mode === "dialog") return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [mode]);

  function select(option?: Suggestion) {
    if (!option) {
      setOpen(true);
      input.current?.focus();
      return;
    }
    setOpen(false);
    if (option.provider) onOpenGuide(option.provider.scenarios[0].versionId);
    else if (option.query) onResearch(option.query);
  }

  function group(label: string, choices: Suggestion[]) {
    if (!choices.length) return null;
    return (
      <CommandGroup heading={label}>
        {choices.map((option) => (
          <CommandItem
            value={option.value}
            key={option.value}
            onSelect={() => select(option)}
            className="fg-search-option"
          >
            {option.provider ? (
              <ProviderMark
                name={option.provider.name}
                slug={option.provider.slug}
              />
            ) : (
              <span className="fg-option-radar">
                <Radar size={17} />
              </span>
            )}
            <span className="fg-option-label">
              <strong>{option.title}</strong>
              <small>{option.detail}</small>
            </span>
            <CornerDownLeft
              size={14}
              className="fg-option-return"
              aria-hidden="true"
            />
          </CommandItem>
        ))}
      </CommandGroup>
    );
  }
  return (
    <div ref={root} className={"fg-provider-search fg-search-" + mode}>
      <Command
        shouldFilter={false}
        value={selected}
        onValueChange={setSelected}
        loop
        label="Search providers by name or website"
        onKeyDown={(event) => {
          if (event.key === "Escape" && mode === "inline") {
            setOpen(false);
            input.current?.blur();
          }
          if (event.key === "Tab" && mode === "inline") setOpen(false);
        }}
      >
        <div className="fg-command-line">
          <CommandInput
            ref={input}
            aria-label="Search providers by name or website"
            placeholder="App name or website"
            value={query}
            onValueChange={(value) => {
              setQuery(value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            maxLength={250}
            autoComplete="off"
            spellCheck={false}
            autoFocus={mode === "dialog"}
          />
          {mode === "inline" && (
            <Button
              size="sm"
              className="fg-find"
              onClick={() => {
                if (!trimmed && !open) {
                  setOpen(true);
                  input.current?.focus();
                  return;
                }
                select(
                  options.find((item) => item.value === selected) || options[0],
                );
              }}
            >
              Find guide
              <ArrowRight size={15} />
            </Button>
          )}
        </div>
        {expanded && (
          <div className="fg-options-pane">
            <CommandList>
              {group("Saved guides", known)}
              {group("Live research", live)}
              {!options.length && (
                <div className="fg-search-help">
                  Enter an app name or its public website.
                </div>
              )}
            </CommandList>
            {trimmed && (
              <p className="fg-search-help">
                For similar names, enter the provider’s official website.
              </p>
            )}
          </div>
        )}
      </Command>
    </div>
  );
}

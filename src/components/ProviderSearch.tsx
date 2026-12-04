"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, CornerDownLeft, Radar } from "lucide-react";
import {
  directoryProviderCount,
  searchDirectory,
  type DirectoryHit,
} from "@/lib/directory-search";
import type { ProviderResult } from "@/lib/types";
import { Button } from "./ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./ui/command";
import { ProviderMark } from "./ProviderMark";

export type StartResearch = (
  query: string,
  scenario?: string,
  toolkitSlug?: string,
  refresh?: boolean,
) => void;

type Suggestion = {
  value: string;
  title: string;
  detail: string;
  slug?: string;
  guideId?: string;
  toolkitSlug?: string;
  managed?: boolean;
  matchesWebsite?: boolean;
};

interface ProviderSearchProps {
  providers: ProviderResult[];
  onOpenGuide: (id: string) => void;
  onResearch: StartResearch;
  mode?: "inline" | "dialog";
}

function identifier(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function publicHost(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];
}

function websiteInput(value: string): URL | null {
  if (!value.includes(".") || /\s/.test(value)) return null;
  try {
    const url = new URL(
      /^https?:\/\//i.test(value) ? value : "https://" + value,
    );
    return url.hostname.includes(".") ? url : null;
  } catch {
    return null;
  }
}

function providerIdentity(provider: ProviderResult) {
  return identifier(provider.name) + "@" + publicHost(provider.domain);
}

function directorySuggestion(hit: DirectoryHit): Suggestion {
  return {
    value: "toolkit-" + hit.slug,
    title: hit.name,
    slug: hit.slug,
    guideId: hit.guideId,
    toolkitSlug: hit.slug,
    managed: hit.managed,
    matchesWebsite: hit.matchesWebsite,
    detail: hit.managed ? "Composio-managed OAuth" : "Bring your own OAuth app",
  };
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
  const term = publicHost(trimmed);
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
        if (Array.isArray(data.providers) && !controller.signal.aborted)
          setRemote({ term, providers: data.providers });
      } catch {
        /* The local directory and already loaded guides remain available offline. */
      }
    }, 160);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [expanded, term]);

  useEffect(() => {
    if (mode === "dialog") return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [mode]);

  const savedBySlug = new Map(
    providers.map((provider) => [provider.slug, provider]),
  );
  if (remote?.term === term) {
    for (const provider of remote.providers)
      savedBySlug.set(provider.slug, provider);
  }
  const savedProviders = Array.from(savedBySlug.values()).filter(
    (provider) => provider.scenarios.length,
  );
  const hits = searchDirectory(trimmed, savedProviders, trimmed ? 12 : 10);
  const website = websiteInput(trimmed);
  const savedHostMatches =
    website && term !== "docs.composio.dev"
      ? savedProviders.filter(
          (provider) => publicHost(provider.domain) === term,
        )
      : [];
  const uniqueSavedHost =
    website?.protocol === "https:" &&
    !website.username &&
    !website.password &&
    !website.port &&
    website.pathname === "/" &&
    !website.search &&
    !website.hash &&
    new Set(savedHostMatches.map(providerIdentity)).size === 1;
  const linkedIds = new Set(
    hits.flatMap((hit) => (hit.guideId ? [hit.guideId] : [])),
  );
  const representedProviders = new Set(
    savedProviders
      .filter((provider) =>
        provider.scenarios.some((scenario) =>
          linkedIds.has(scenario.versionId),
        ),
      )
      .map(providerIdentity),
  );
  const saved: Suggestion[] = [];
  const directory: Suggestion[] = [];
  for (const hit of hits) {
    const option = directorySuggestion(hit);
    (hit.guideId ? saved : directory).push(option);
  }

  for (const provider of savedProviders) {
    const identity = providerIdentity(provider);
    if (representedProviders.has(identity)) continue;
    if (website && term === "docs.composio.dev") continue;
    if (
      term &&
      ![provider.name, provider.domain, provider.slug].some((value) =>
        value.toLowerCase().includes(term),
      )
    )
      continue;
    const associated =
      website && term === publicHost(provider.domain)
        ? searchDirectory(
            provider.toolkitSlug || provider.name,
            savedProviders,
            3,
          ).find((hit) =>
            provider.scenarios.some(
              (scenario) => scenario.versionId === hit.guideId,
            ),
          )
        : undefined;
    saved.push(
      associated
        ? directorySuggestion(associated)
        : {
            value: "saved-" + provider.slug,
            title: provider.name,
            slug: provider.slug,
            guideId: provider.scenarios[0].versionId,
            detail: provider.domain,
          },
    );
    representedProviders.add(identity);
  }

  const needle = identifier(trimmed);
  const exact = (option: Suggestion) => {
    if (!trimmed) return false;
    if (option.matchesWebsite) return true;
    if (website) {
      return Boolean(
        uniqueSavedHost &&
        option.guideId &&
        savedHostMatches.some((provider) =>
          provider.scenarios.some(
            (scenario) => scenario.versionId === option.guideId,
          ),
        ),
      );
    }
    return [option.title, option.slug].some(
      (value) => value && identifier(value) === needle,
    );
  };
  saved.sort((left, right) => Number(exact(right)) - Number(exact(left)));
  directory.sort((left, right) => Number(exact(right)) - Number(exact(left)));
  const exactSaved = saved.length > 0 && exact(saved[0]);
  const exactDirectory = directory.length > 0 && exact(directory[0]);
  const savedGroup = {
    label: "Saved guides",
    choices: saved.slice(0, trimmed ? 5 : 2),
  };
  const examples = directory.slice(0, 4);
  const customExample = directory.find((option) => option.managed === false);
  if (customExample && examples.every((option) => option.managed))
    examples.splice(3, 1, customExample);
  const directoryGroup = {
    label: "OAuth directory",
    choices: trimmed ? directory.slice(0, 7) : examples,
  };
  const groups =
    exactDirectory && !exactSaved
      ? [directoryGroup, savedGroup]
      : [savedGroup, directoryGroup];
  const typedLookup: Suggestion = {
    value: "custom-lookup",
    title: trimmed,
    detail: "Investigate official sources and generate a shareable guide",
    // Keep a pasted documentation URL intact, even if its domain is in the directory.
    toolkitSlug: !website && exactDirectory ? directory[0].toolkitSlug : undefined,
  };
  if (trimmed && (website || exactSaved || !exactDirectory)) {
    groups.unshift({ label: "Live research", choices: [typedLookup] });
  }
  const choices = groups.flatMap((group) => group.choices);
  const active =
    choices.find((option) => option.value === selected) || choices[0];

  function select(option?: Suggestion) {
    if (!option) {
      setOpen(true);
      input.current?.focus();
      return;
    }
    setOpen(false);
    input.current?.blur();
    if (option.guideId) onOpenGuide(option.guideId);
    else onResearch(option.title, undefined, option.toolkitSlug, true);
  }

  return (
    <div
      ref={root}
      className={"fg-provider-search fg-search-" + mode}
      onBlur={(event) => {
        if (
          mode === "inline" &&
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <Command
        shouldFilter={false}
        value={active?.value || ""}
        onValueChange={setSelected}
        loop
        label="Search providers by name or website"
        onKeyDown={(event) => {
          if (event.key === "Escape" && mode === "inline") {
            setOpen(false);
            input.current?.blur();
          }
        }}
      >
        <div className="fg-command-line">
          <CommandInput
            ref={input}
            aria-label="Search providers by name or website"
            aria-expanded={expanded}
            placeholder="App name or website"
            value={query}
            onValueChange={(value) => {
              setSelected("");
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
                if (!trimmed) {
                  setOpen(true);
                  input.current?.focus();
                  return;
                }
                select(typedLookup);
              }}
            >
              Research app
              <ArrowRight size={15} />
            </Button>
          )}
        </div>
        {expanded && (
          <div className="fg-options-pane">
            <CommandList>
              {groups
                .filter((group) => group.choices.length > 0)
                .map((group) => (
                  <CommandGroup heading={group.label} key={group.label}>
                    {group.choices.map((option) => (
                      <CommandItem
                        value={option.value}
                        key={option.value}
                        onSelect={() => select(option)}
                        className="fg-search-option"
                      >
                        {option.slug ? (
                          <ProviderMark
                            name={option.title}
                            slug={option.slug}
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
                        <span className="fg-option-action">
                          {option.guideId ? "Open guide" : "Research"}
                        </span>
                        <CornerDownLeft
                          size={14}
                          className="fg-option-return"
                          aria-hidden="true"
                        />
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ))}
            </CommandList>
            <div className="fg-search-source">
              <a
                href="https://docs.composio.dev/toolkits/managed-auth"
                target="_blank"
                rel="noreferrer"
              >
                Composio directory ·{" "}
                {directoryProviderCount.toLocaleString("en-US")} OAuth providers
                <ArrowUpRight size={12} aria-hidden="true" />
              </a>
            </div>
          </div>
        )}
      </Command>
    </div>
  );
}

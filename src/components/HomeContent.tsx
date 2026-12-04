"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { ProviderResult } from "@/lib/types";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { navigateInWorkspace } from "./Brand";
import { ProviderMark } from "./ProviderMark";
import { ProviderSearch, type StartResearch } from "./ProviderSearch";

type HomeProps = {
  providers: ProviderResult[];
  onOpenGuide: (id: string) => void;
  onResearch: StartResearch;
};

const starterTopics: Record<string, string> = {
  "google-drive": "Selected files or full Drive access",
  notion: "Direct installs or a Marketplace listing",
  linear: "Private or public workspace installs",
};

export function HomeContent({ providers, onOpenGuide, onResearch }: HomeProps) {
  const [filter, setFilter] = useState("all");
  const ready = providers.filter((provider) => provider.scenarios.length);
  const visible = ready.filter(
    (provider) =>
      filter === "all" ||
      filter ===
        (provider.origin ??
          (starterTopics[provider.slug] ? "library" : "research")),
  );

  return (
    <div className="fg-library">
      <section className="fg-library-search" aria-labelledby="library-title">
        <h1 id="library-title">Find an OAuth guide</h1>
        <p>
          Search for an app to see its setup steps and approval requirements, or
          enter a website to research it live.
        </p>
        <ProviderSearch
          providers={providers}
          onOpenGuide={onOpenGuide}
          onResearch={onResearch}
        />
      </section>

      <section aria-labelledby="directory-title" className="fg-saved-guides">
        <div className="fg-saved-heading">
          <h2 id="directory-title">
            Saved guides <span>{ready.length}</span>
          </h2>
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger size="sm" aria-label="Filter saved guides">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="end">
              <SelectItem value="all">All guides</SelectItem>
              <SelectItem value="library">Starter guides</SelectItem>
              <SelectItem value="research">Researched guides</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {visible.length ? (
          <ul className="fg-saved-list">
            {visible.map((provider) => {
              const { versionId } = provider.scenarios[0];
              const topic =
                starterTopics[provider.slug] ||
                (provider.domain === "docs.composio.dev"
                  ? "Provider registration"
                  : provider.domain);
              return (
                <li key={provider.slug}>
                  <a
                    href={"/?guide=" + encodeURIComponent(versionId)}
                    aria-label={"Open " + provider.name + " guide"}
                    onClick={(event) =>
                      navigateInWorkspace(event, () => onOpenGuide(versionId))
                    }
                  >
                    <ProviderMark slug={provider.slug} name={provider.name} />
                    <span className="fg-saved-provider">
                      <strong>{provider.name}</strong>
                      <span>{topic}</span>
                    </span>
                    <span className="fg-saved-count">
                      {provider.scenarios.length}{" "}
                      {provider.scenarios.length === 1
                        ? "scenario"
                        : "scenarios"}
                    </span>
                    <ChevronRight aria-hidden="true" size={16} />
                  </a>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="fg-saved-empty">
            {filter === "research"
              ? "No researched guides yet."
              : "No saved guides here yet."}{" "}
            Search for a provider above to create one.
          </p>
        )}
      </section>
    </div>
  );
}

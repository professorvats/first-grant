"use client";

import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  FileSearch,
  Layers2,
  Network,
  Search,
} from "lucide-react";
import type { ProviderResult } from "@/lib/types";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./ui/card";
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs";
import { navigateInWorkspace } from "./Brand";
import { ProviderMark } from "./ProviderMark";
import { ProviderSearch, type StartResearch } from "./ProviderSearch";

function ProtocolSketch() {
  return (
    <svg
      className="fg-protocol-sketch"
      viewBox="0 0 340 190"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id="fg-protocol-dot"
          width="14"
          height="14"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="3" cy="3" r=".9" fill="#779198" opacity=".42" />
        </pattern>
      </defs>
      <rect width="340" height="190" fill="url(#fg-protocol-dot)" />
      <g
        stroke="#3d6b67"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M8 45h50l36 37h39m76 13h24l33-34h62M29 151h49l38-39h17" />
        <path d="M16 88h43l17 17h56m76 3h30l35 34h54" strokeDasharray="3 5" />
      </g>
      <g fill="#15272a" stroke="#529487">
        <rect x="2" y="39" width="12" height="12" rx="3" />
        <rect x="318" y="55" width="12" height="12" rx="3" />
        <rect x="22" y="145" width="12" height="12" rx="3" />
        <rect x="318" y="136" width="12" height="12" rx="3" />
      </g>
      <circle cx="172" cy="99" r="54" stroke="#2b4142" strokeDasharray="3 6" />
      <path
        d="m172 47 43 25v51l-43 25-43-25V72z"
        fill="#152a29"
        stroke="#3a655d"
        strokeWidth="1.5"
      />
      <path
        d="m172 56 35.5 20.5v42L172 139l-35.5-20.5v-42z"
        fill="#15302c"
        stroke="#61cbb1"
        strokeWidth="1.4"
      />
      <g
        transform="translate(149 76)"
        stroke="#78e8ca"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M24 20a9.5 9.5 0 1 0-8.8 9.4L20 34h5v4h4v4h7v-7L23.4 22.4z" />
        <circle cx="13" cy="18" r="2" />
      </g>
      <g fill="#70d9bd">
        <circle cx="77" cy="65" r="2.6" />
        <circle cx="251" cy="77" r="2.6" />
        <circle cx="98" cy="130" r="2.6" />
      </g>
    </svg>
  );
}

type HomeProps = {
  providers: ProviderResult[];
  onOpenGuide: (id: string) => void;
  onResearch: StartResearch;
  onProcess: () => void;
};
type DirectoryFilter = "all" | "library" | "research";

export function HomeContent({
  providers,
  onOpenGuide,
  onResearch,
  onProcess,
}: HomeProps) {
  const [filter, setFilter] = useState<DirectoryFilter>("all");
  const ready = providers.filter((provider) => provider.scenarios.length);
  function origin(provider: ProviderResult) {
    return (
      provider.origin ??
      (["google-drive", "linear", "notion"].includes(provider.slug)
        ? "library"
        : "research")
    );
  }
  const filtered = ready.filter(
    (item) => filter === "all" || origin(item) === filter,
  );
  return (
    <div className="fg-library">
      <section className="fg-hero" aria-labelledby="library-title">
        <div className="fg-hero-info">
          <h1 id="library-title">
            Find your <span>OAuth guide.</span>
          </h1>
          <p>
            Search saved guides and Composio’s OAuth directory for setup steps
            and review timelines. Enter any other app’s website to research it
            live.
          </p>
          <ProviderSearch
            providers={providers}
            onOpenGuide={onOpenGuide}
            onResearch={onResearch}
          />
        </div>
        <ProtocolSketch />
      </section>
      <section className="fg-directory" aria-labelledby="directory-title">
        <div className="fg-section-head">
          <div>
            <h2 id="directory-title">Saved guides</h2>
            <p>
              {ready.length} {ready.length === 1 ? "provider" : "providers"} in
              your guide library
            </p>
          </div>
          <Tabs
            value={filter}
            onValueChange={(value) => setFilter(value as DirectoryFilter)}
          >
            <TabsList
              aria-label="Filter guide directory"
              className="fg-directory-tabs"
            >
              <TabsTrigger value="all">All guides</TabsTrigger>
              <TabsTrigger value="library">Starter</TabsTrigger>
              <TabsTrigger value="research">Researched</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div className="fg-provider-grid">
          {filtered.map((provider) => (
            <Card className="fg-provider-card" key={provider.slug}>
              <CardHeader className="fg-provider-head">
                <ProviderMark slug={provider.slug} name={provider.name} />
                <Badge variant="outline" className="fg-provider-badge">
                  {origin(provider) === "library" ? (
                    <>
                      <BookOpen />
                      Starter guide
                    </>
                  ) : (
                    <>
                      <FileSearch />
                      Researched
                    </>
                  )}
                </Badge>
              </CardHeader>
              <CardContent className="fg-provider-copy">
                <CardTitle>
                  <a
                    href={
                      "/?guide=" +
                      encodeURIComponent(provider.scenarios[0].versionId)
                    }
                    onClick={(event) =>
                      navigateInWorkspace(event, () =>
                        onOpenGuide(provider.scenarios[0].versionId),
                      )
                    }
                  >
                    {provider.name}
                  </a>
                </CardTitle>
                <p>{provider.description}</p>
              </CardContent>
              <CardFooter className="fg-provider-footer">
                <span>
                  <Layers2 size={14} />
                  {provider.scenarios.length}{" "}
                  {provider.scenarios.length === 1 ? "scenario" : "scenarios"}
                </span>
                <ArrowRight size={16} />
              </CardFooter>
            </Card>
          ))}
        </div>
        {!filtered.length && (
          <Card className="fg-empty">
            <CardContent>
              <Search size={22} />
              <h3>
                {filter === "research"
                  ? "No researched guides yet"
                  : "No guides here yet"}
              </h3>
              <p>
                Enter a provider name or website above to research its OAuth
                requirements.
              </p>
            </CardContent>
          </Card>
        )}
      </section>
      <Card className="fg-process-callout">
        <CardContent>
          <span className="fg-process-icon">
            <Network size={19} />
          </span>
          <div>
            <h2>How OAuth works</h2>
            <p>
              Follow the path from app registration to a user’s first authorized
              connection.
            </p>
          </div>
          <Button variant="ghost" asChild>
            <a
              href="/?view=process"
              onClick={(event) => navigateInWorkspace(event, onProcess)}
            >
              View process
              <ArrowUpRight size={15} />
            </a>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

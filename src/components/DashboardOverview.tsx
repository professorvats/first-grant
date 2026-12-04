"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, ChartNoAxesColumn, CircleCheck, CircleDashed } from "lucide-react";
import { parseAgentRun, readAgentRun, savedAgentGuides } from "@/lib/board-agent";
import { directoryTotals } from "@/lib/directory-search";
import type { ProviderResult } from "@/lib/types";
import { Button } from "./ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { navigateInWorkspace } from "./Brand";

type Bucket = { label: string; count: number };

function Distribution({ label, buckets }: { label: string; buckets: Bucket[] }) {
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  return <figure className="fg-distribution" aria-label={label}>
    <div className="fg-distribution-bar" aria-hidden="true">
      {buckets.map(({ label, count }, index) => count > 0 && <span key={label} data-tone={index} style={{ flexGrow: count }} />)}
    </div>
    <dl>{buckets.map(({ label, count }, index) => <div key={label}>
      <dt><i data-tone={index} aria-hidden="true" />{label}</dt><dd>{count.toLocaleString("en-US")}</dd>
    </div>)}</dl>
  </figure>;
}

type Recent = { id: string; label: string; status: "verified" | "blocked"; checkedAt: string };

export function DashboardOverview({ providers, onOpenGuide, onRunAgent }: { providers: ProviderResult[]; onOpenGuide: (id: string) => void; onRunAgent: (id: string) => void }) {
  const options = useMemo(() => providers.flatMap(provider => provider.scenarios.map(option => ({
    id: option.versionId, label: provider.name + " · " + option.label,
  }))), [providers]);
  const [choice, setChoice] = useState("");
  const selected = options.some(o => o.id === choice) ? choice : options[0]?.id;
  const [recent, setRecent] = useState<Recent[] | null>(null);
  useEffect(() => {
    function refresh() {
      const known = new Map(options.map(option => [option.id, option]));
      for (const saved of savedAgentGuides()) if (!known.has(saved.id)) known.set(saved.id, saved);
      const results = Array.from(known.values()).flatMap(option => {
        const result = parseAgentRun(readAgentRun(option.id));
        return result ? [{ ...option, status: result.status, checkedAt: result.checkedAt }] : [];
      });
      results.sort((a,b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt));
      setRecent(results);
    }
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [options]);
  const totalGuides = new Set([...options.map(o => o.id), ...(recent ?? []).map(r => r.id)]).size;
  const passed = recent?.filter(item => item.status === "verified").length ?? 0;
  return <>
    {selected && <section className="fg-agent-launch" aria-labelledby="launch-title">
      <div><h2 id="launch-title">Run a setup check</h2><p>Choose a guide to check its evidence and find your next task.</p></div>
      <div className="fg-launch-controls"><Select value={selected} onValueChange={setChoice}>
        <SelectTrigger aria-label="Guide to check"><SelectValue /></SelectTrigger>
        <SelectContent>{options.map(o => <SelectItem value={o.id} key={o.id}>{o.label}</SelectItem>)}</SelectContent>
      </Select><Button onClick={() => onRunAgent(selected)}>Run agent</Button></div>
    </section>}
    <section className="fg-overview-grid" aria-label="Workspace overview">
      <article className="fg-metric-panel">
        <h2><ChartNoAxesColumn aria-hidden="true" />OAuth directory</h2>
        <p className="fg-metric-value">{directoryTotals.total.toLocaleString("en-US")} <span>toolkits</span></p>
        <Distribution label="OAuth app ownership" buckets={[
          { label: "Managed option available", count: directoryTotals.managed },
          { label: "Bring your own app", count: directoryTotals.custom },
        ]} />
      </article>
      <article className="fg-metric-panel">
        <h2><Activity aria-hidden="true" />Setup agent</h2>
        <p className="fg-metric-value">{recent?.length ?? "–"} <span>of {totalGuides} guides checked</span></p>
        {recent ? <Distribution label="Latest check per saved guide on this device" buckets={[
          { label: "Verified", count: passed }, { label: "Needs attention", count: recent.length - passed },
          { label: "Unchecked", count: totalGuides - recent.length },
        ]} /> : <p>Loading checks from this browser…</p>}
      </article>
    </section>
    {recent && recent.length > 0 && <section className="fg-recent" aria-label="Recent agent checks">
      <h2>Recent checks <span>On this device</span></h2>
      <ul>{recent.slice(0,3).map(item => <li key={item.id}>
        <a href={"/?guide=" + encodeURIComponent(item.id)} onClick={event => navigateInWorkspace(event, () => onOpenGuide(item.id))}>
          {item.status === "verified" ? <CircleCheck aria-hidden="true" /> : <CircleDashed aria-hidden="true" />}
          <span>{item.label}</span><small>{item.status === "verified" ? "Verified" : "Needs attention"}</small>
        </a>
      </li>)}</ul>
    </section>}
  </>;
}

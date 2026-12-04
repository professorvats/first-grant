"use client";

import { Download } from "lucide-react";
import { Button } from "./ui/button";
import type { Guide, Step } from "@/lib/types";
import type { AgentCheckResult } from "@/lib/board-agent";
import type { TaskStatus } from "@/lib/task-progress";
import { agentHandoff } from "@/lib/agent-handoff";

export function GuideHandoff({ guide, steps, statuses, result }: {
  guide: Guide; steps: Step[]; statuses: ReadonlyMap<string, TaskStatus>; result: AgentCheckResult | null;
}) {
  function download() {
    const url = new URL("/", window.location.origin);
    url.searchParams.set("guide", guide.versionId);
    const text = agentHandoff(guide, steps, statuses, result, url.href);
    const blobUrl = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = blobUrl;
    anchor.download = guide.versionId + "-handoff.md";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
  }
  return <Button size="sm" variant="ghost" onClick={download}><Download aria-hidden="true" />Download handoff</Button>;
}

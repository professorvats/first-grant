"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./ui/collapsible";
import {
  Check,
  ChevronDown,
  CircleAlert,
  LoaderCircle,
  RotateCcw,
  X,
} from "lucide-react";
import type { ResearchEvent } from "@/lib/types";

export function useGuideResearch(onSaved: (id: string) => void) {
  const active = useRef<AbortController | null>(null);
  const [term, setTerm] = useState("");
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<string[]>([]);
  const [completedId, setCompletedId] = useState("");
  const [error, setError] = useState("");
  const lastRequest = useRef<{
    query: string;
    scenario: string;
    toolkitSlug?: string;
    refresh: boolean;
  }>({ query: "", scenario: "", refresh: true });
  useEffect(() => () => active.current?.abort(), []);

  function dismiss() {
    active.current?.abort();
    active.current = null;
    setRunning(false);
    setError("");
    setTerm("");
    setCompletedId("");
    setEvents([]);
  }

  async function run(
    query: string,
    scenario = "",
    toolkitSlug?: string,
    refresh = !toolkitSlug,
  ) {
    if (!query.trim()) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    lastRequest.current = { query, scenario, toolkitSlug, refresh };
    setTerm(query);
    setCompletedId("");
    setEvents([]);
    setError("");
    setRunning(true);
    try {
      const response = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          ...(scenario ? { scenario } : {}),
          ...(toolkitSlug ? { toolkitSlug } : {}),
          refresh,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => null);
        throw new Error(
          typeof failure?.error === "string"
            ? failure.error
            : "Research could not start. Try again in a moment.",
        );
      }
      if (!response.body)
        throw new Error("The research stream was unavailable. Try again.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let saved = false;
      function receive(line: string) {
        if (!line.trim() || controller.signal.aborted || saved) return;
        const event = JSON.parse(line) as ResearchEvent;
        if (event.type === "error")
          throw new Error(
            event.message || "Research stopped before a guide was saved.",
          );
        if (event.type === "progress") {
          setEvents((history) =>
            history.at(-1) === event.message
              ? history
              : [...history, event.message],
          );
        }
        if (event.type === "complete" && event.versionId) {
          saved = true;
          setCompletedId(event.versionId);
          setTerm("");
          onSaved(event.versionId);
        }
      }
      while (!saved) {
        const chunk = await reader.read();
        buffer += decoder.decode(chunk.value, { stream: !chunk.done });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) receive(line);
        if (chunk.done) {
          receive(buffer);
          break;
        }
      }
      if (!saved)
        throw new Error(
          "The connection ended before a guide was saved. Retry the research.",
        );
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(
        cause instanceof SyntaxError
          ? "A research update was unreadable. Retry the request."
          : cause instanceof Error
            ? cause.message
            : "Could not finish research. Try again.",
      );
    } finally {
      if (active.current === controller) {
        active.current = null;
        setRunning(false);
      }
    }
  }
  return {
    term,
    completedId,
    running,
    events,
    error,
    dismiss,
    run,
    retry: () =>
      run(
        lastRequest.current.query,
        lastRequest.current.scenario,
        lastRequest.current.toolkitSlug,
        lastRequest.current.refresh,
      ),
  };
}

export function ResearchActivity({
  research,
  guideId,
}: {
  guideId?: string | null;
  research: ReturnType<typeof useGuideResearch>;
}) {
  if (!research.term) {
    if (!guideId || research.completedId !== guideId || !research.events.length) return null;
    return <details className="fg-research-receipt">
      <summary>Research complete · View activity</summary>
      <ol>{research.events.map((message, index) => <li key={index}>{message}</li>)}</ol>
    </details>;
  }
  if (research.error)
    return (
      <Alert className="fg-research-error" role="alert">
        <CircleAlert />
        <AlertTitle>Research needs attention</AlertTitle>
        <AlertDescription>
          <p>{research.error}</p>
          <div className="fg-research-controls">
            <Button size="sm" variant="outline" onClick={research.retry}>
              <RotateCcw />
              Try again
            </Button>
            <Button variant="ghost" size="sm" onClick={research.dismiss}>
              Dismiss
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    );
  return (
    <Card className="fg-research-run">
      <CardContent>
        <div className="fg-research-head">
          <LoaderCircle className="fg-spin" />
          <strong>Researching {research.term}</strong>
          <Button
            variant="ghost"
            size="icon"
            onClick={research.dismiss}
            aria-label="Cancel research"
          >
            <X />
          </Button>
        </div>
        <p role="status" aria-live="polite">
          {research.events.at(-1) || "Starting the research request…"}
        </p>
        {research.events.length > 1 && (
          <Collapsible>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="fg-research-history">
                Research activity <ChevronDown />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul className="fg-event-list">
                {research.events.map((event, index) => (
                  <li key={index}>
                    <Check size={13} />
                    {event}
                  </li>
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        )}
      </CardContent>
    </Card>
  );
}

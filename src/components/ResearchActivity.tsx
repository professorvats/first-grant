"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, LoaderCircle, RotateCcw, X } from "lucide-react";
import type { ResearchEvent } from "@/lib/types";

export function useGuideResearch() {
  const router = useRouter();
  const active = useRef<AbortController | null>(null);
  const [term, setTerm] = useState("");
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<string[]>([]);
  const [error, setError] = useState("");
  const lastRequest = useRef({ query: "", scenario: "" });
  useEffect(() => () => active.current?.abort(), []);

  function dismiss() {
    active.current?.abort();
    active.current = null;
    setRunning(false);
    setError("");
    setTerm("");
    setEvents([]);
  }

  async function run(query: string, scenario = "") {
    if (!query.trim()) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    lastRequest.current = { query, scenario };
    setTerm(query);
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
          refresh: true,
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
          router.push("/g/" + encodeURIComponent(event.versionId));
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
    running,
    events,
    error,
    dismiss,
    run,
    retry: () => run(lastRequest.current.query, lastRequest.current.scenario),
  };
}

export function ResearchActivity({
  research,
}: {
  research: ReturnType<typeof useGuideResearch>;
}) {
  if (!research.term) return null;
  return (
    <section className="research-activity" aria-label="Research progress">
      <div className="research-title">
        {research.error ? (
          <CircleAlert size={19} aria-hidden="true" />
        ) : (
          <LoaderCircle className="spin" size={19} aria-hidden="true" />
        )}
        <strong>
          {research.error
            ? "Research needs attention"
            : "Researching " + research.term}
        </strong>
        <button
          type="button"
          className="icon-button"
          aria-label={
            research.running ? "Cancel research" : "Dismiss research status"
          }
          onClick={research.dismiss}
        >
          <X size={16} />
        </button>
      </div>
      <div
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        className="research-log"
      >
        {research.events.length === 0 && !research.error && (
          <p>Starting the research request…</p>
        )}
        {research.events.map((event, index) => (
          <p key={index}>
            <Check size={14} aria-hidden="true" />
            {event}
          </p>
        ))}
      </div>
      {research.error && (
        <div className="research-error" role="alert">
          <p>{research.error}</p>
          <button
            type="button"
            className="outline-button small"
            onClick={research.retry}
          >
            <RotateCcw size={14} />
            Try again
          </button>
        </div>
      )}
    </section>
  );
}

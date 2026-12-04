"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Guide } from "./types";
import { validGuideId, workspaceHref, workspaceLocation, type WorkspaceLocation, type WorkspaceView } from "./workspace-location";

const missing = "This guide link could not be found. Choose a provider from the library or research it again.";

export function useWorkspaceGuide(initialGuide: Guide | null, initialGuideId?: string, initialView?: WorkspaceView) {
  const firstId = initialGuide?.versionId ?? initialGuideId ?? null;
  const [state, setState] = useState({
    view: initialView ?? (firstId ? "guide" : "library") as WorkspaceView,
    guideId: firstId, guide: initialGuide, loading: false, error: firstId && !initialGuide ? missing : "",
  });
  const cache = useRef(new Map<string, Guide>(initialGuide ? [[initialGuide.versionId, initialGuide]] : []));
  const pending = useRef<AbortController | null>(null);

  const navigate = useCallback((target: WorkspaceLocation, push: boolean) => {
    pending.current?.abort();
    pending.current = null;
    const { guideId, view } = target;
    const href = workspaceHref(view, guideId);
    if (push && window.location.pathname + window.location.search !== href) {
      window.history.pushState(null, "", href);
    }
    const seed = guideId ? cache.current.get(guideId) : null;
    if (!guideId || seed || !validGuideId(guideId)) {
      setState({ view, guideId, guide: seed ?? null, loading: false, error: guideId && !seed ? missing : "" });
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setState({ view, guideId, guide: null, loading: true, error: "" });
    void (async () => {
      try {
        const response = await fetch("/api/guides/" + encodeURIComponent(guideId), { signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 404 ? missing : "The guide could not be loaded. Please try again.");
        const { guide } = await response.json() as { guide: Guide };
        if (controller.signal.aborted) return;
        cache.current.set(guideId, guide);
        setState({ view, guideId, guide, loading: false, error: "" });
      } catch (err) {
        if (!controller.signal.aborted) setState({ view, guideId, guide: null, loading: false, error: err instanceof Error ? err.message : missing });
      }
    })();
  }, []);

  useEffect(() => {
    const back = () => navigate(workspaceLocation(new URLSearchParams(window.location.search)), false);
    window.addEventListener("popstate", back);
    return () => { pending.current?.abort(); window.removeEventListener("popstate", back); };
  }, [navigate]);

  useEffect(() => {
    document.title = state.guide ? state.guide.provider + " OAuth guide · First Grant" :
      state.view === "process" ? "OAuth process · First Grant" : "First Grant · OAuth setup workspace";
  }, [state.guide, state.view]);

  const openGuide = useCallback((id: string) => navigate({ view: "guide", guideId: id }, true), [navigate]);
  const openLibrary = useCallback(() => navigate({ view: "library", guideId: null }, true), [navigate]);
  const openProcess = useCallback(() => navigate({ view: "process", guideId: null }, true), [navigate]);
  return { ...state, openGuide, openLibrary, openProcess };
}

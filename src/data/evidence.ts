import type { Finding, Guide, Source } from "../lib/types";

export const checkedAt = "2026-12-04";

export function source(id: string, title: string, url: string, section: string, excerpt: string): Source {
  return { id, title, url, section, excerpt, checkedAt };
}

export function documented(text: string, ...sourceIds: string[]): Finding {
  return { text, kind: "documented", sourceIds };
}

export function tested(text: string, ...sourceIds: string[]): Finding {
  return { text, kind: "tested", sourceIds };
}

export function estimate(text: string): Finding {
  return { text, kind: "estimate", sourceIds: [] };
}

export function unknown(text: string, ...sourceIds: string[]): Finding {
  return { text, kind: "unknown", sourceIds };
}

export function libraryGuide(guide: Omit<Guide, "checkedAt" | "origin" | "status">): Guide {
  return { ...guide, checkedAt, origin: "library", status: "ready" };
}

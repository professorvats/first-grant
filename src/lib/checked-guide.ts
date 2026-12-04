import { z } from "zod";
import type { Guide } from "./types";

const text = z.string().trim().min(1).max(16000);
const finding = z.object({
  text, kind: z.enum(["tested", "documented", "estimate", "unknown"]),
  sourceIds: z.array(z.string()).max(30),
});

const shape = z.object({
  versionId: z.string().regex(/^[a-zA-Z0-9-]{1,100}$/),
  toolkitSlug: z.string().min(1).max(120).optional(),
  provider: text, slug: z.string().regex(/^[a-z0-9-]{1,120}$/), domain: text,
  scenario: text, scenarioId: z.string().regex(/^[a-zA-Z0-9-]{1,100}$/),
  summary: text, difficulty: finding, effort: finding, wait: finding, nextAction: text,
  steps: z.array(z.object({
    id: text, title: text, phase: z.enum(["First test","Customer launch","Marketplace listing"]),
    owner: z.enum(["Developer","Agent","Provider","Workspace admin"]), verifiedByResearch: z.literal(true).optional(), action: text,
    doneWhen: text, blocker: text, evidence: finding,
  })).max(50),
  sources: z.array(z.object({
    id: text, title: text, url: z.url({ protocol: /^https?$/ }), section: text, excerpt: text,
    checkedAt: text,
  })).max(50),
  researchMethod: z.enum(["extractive","model-reviewed"]).optional(),
  researchEntry: z.url({ protocol: /^https$/ }).optional(),
  checkedAt: text, origin: z.enum(["library","research"]), status: z.enum(["ready","partial"]),
  unknowns: z.array(text).max(50),
});

export function checkedGuide(value: unknown): Guide {
  const guide = shape.parse(value);
  const ids = new Set(guide.sources.map(source => source.id));
  if (ids.size !== guide.sources.length) throw new Error("Duplicate source ID.");
  for (const fact of [guide.effort, guide.wait, guide.difficulty, ...guide.steps.map(s => s.evidence)]) {
    if (fact.sourceIds.some(id => !ids.has(id))) throw new Error("A source is missing from the evidence record.");
    if ((fact.kind === "documented" || fact.kind === "tested") && !fact.sourceIds.length) {
      throw new Error("Evidence is missing for a provider claim.");
    }
  }
  for (const step of guide.steps) {
    if (!step.verifiedByResearch) continue;
    const proof = guide.sources.some(source => {
      if (source.checkedAt !== guide.checkedAt || !step.evidence.sourceIds.includes(source.id)) return false;
      if (step.id === "locate-registration") {
        return step.evidence.kind === "tested" && source.id === "registration-check";
      }
      return step.id === "select-test-operation" && step.evidence.kind === "documented" &&
        !!guide.toolkitSlug && source.id === "operation" &&
        source.url === "https://docs.composio.dev/toolkits/" + guide.toolkitSlug;
    });
    if (guide.origin !== "research" || step.owner !== "Agent" || !proof) {
      throw new Error("Verified task needs a matching observation from this research run.");
    }
  }
  return guide;
}

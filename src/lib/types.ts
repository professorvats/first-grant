export type EvidenceKind = "tested" | "documented" | "estimate" | "unknown";

export interface Source {
  id: string;
  title: string;
  url: string;
  section: string;
  excerpt: string;
  checkedAt: string;
}

export interface Finding {
  text: string;
  kind: EvidenceKind;
  sourceIds: string[];
}

export interface Step {
  id: string;
  title: string;
  phase: "First test" | "Customer launch" | "Marketplace listing";
  owner: "Developer" | "Agent" | "Provider" | "Workspace admin";
  verifiedByResearch?: true;
  action: string;
  doneWhen: string;
  blocker: string;
  evidence: Finding;
}

export interface Guide {
  versionId: string;
  toolkitSlug?: string;
  provider: string;
  slug: string;
  domain: string;
  scenario: string;
  scenarioId: string;
  summary: string;
  difficulty: Finding;
  effort: Finding;
  wait: Finding;
  nextAction: string;
  steps: Step[];
  sources: Source[];
  checkedAt: string;
  origin: "library" | "research";
  researchMethod?: "extractive" | "model-reviewed";
  researchEntry?: string;
  status: "ready" | "partial";
  unknowns: string[];
}

export interface ProviderResult {
  toolkitSlug?: string;
  origin?: "library" | "research";
  name: string;
  domain: string;
  slug: string;
  description: string;
  scenarios: { id: string; label: string; versionId: string }[];
}

export interface ResearchEvent {
  type: "progress" | "complete" | "error";
  message: string;
  versionId?: string;
  shareUrl?: string;
}

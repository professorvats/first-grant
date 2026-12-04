import { statusLabels, type TaskStatus } from "./task-progress";
import type { AgentCheckResult } from "./board-agent";
import type { Guide, Step } from "./types";

export function agentHandoff(guide: Guide, steps: Step[], statuses: ReadonlyMap<string, TaskStatus>, result: AgentCheckResult | null, guideUrl: string) {
  const lines = [
    "# " + guide.provider + " setup handoff",
    "", "Setup option • " + guide.scenario, "", guideUrl,
    "", "## Next action", "",
  ];
  const next = steps.find(step => step.owner !== "Agent" && statuses.get(step.id) !== "done")
    ?? steps.find(step => statuses.get(step.id) !== "done");
  lines.push(next ? next.owner + " — " + next.action : steps.length ? "All tracked tasks are complete." : guide.nextAction);
  if (result) lines.push("", "## Last agent check", "", result.checkedAt + " • " + result.status, "", result.message);
  if (steps.length) {
    lines.push("", "## Tasks", "");
    for (const step of steps) lines.push("- " + statusLabels[statuses.get(step.id) ?? "todo"] + " · " + step.owner + " — " + step.title);
  }
  if (guide.unknowns.length) lines.push("", "## Still to confirm", "", ...guide.unknowns.map(item => "- " + item));
  if (guide.sources.length) lines.push("", "## Sources", "", ...guide.sources.map(source => "- " + source.title + " — " + source.url));
  return lines.join("\n") + "\n";
}

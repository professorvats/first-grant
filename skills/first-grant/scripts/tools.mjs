import { Readable } from "node:stream";
import { createInterface } from "node:readline";
import { z } from "zod";
import { entry, readThread, saveEntry, searchMemory } from "./memory.mjs";

const short = z.string().trim().min(1).max(2000);
const memoryId = z.uuidv4();
const provider = z.string().trim().min(1).max(256);
const publicSite = "https://first-grant-oauth-guides.sandycider8.chatgpt.site";

async function lookup({ provider, question, toolkitSlug, refresh }, signal, onProgress) {
  const origin = new URL(process.env.FIRST_GRANT_URL || publicSite).origin;
  const timeout = AbortSignal.timeout(165000);
  const options = { signal: signal ? AbortSignal.any([signal, timeout]) : timeout };
  const research = await fetch(origin + "/api/research", {
    ...options, method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: provider, toolkitSlug, refresh }),
  });
  if (!research.ok) {
    const problem = await research.json().catch(() => ({}));
    throw new Error(problem.error || "First Grant lookup returned HTTP " + research.status);
  }
  let versionId;
  if (!research.body) throw new Error("The research stream was unavailable.");
  const lines = createInterface({ input: Readable.fromWeb(research.body), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    const event = JSON.parse(line);
    if (event.type === "error") throw new Error(event.message);
    if (event.type === "progress") await onProgress?.(event.message);
    if (event.type === "complete") versionId = event.versionId;
  }
  if (typeof versionId !== "string" || !/^[a-zA-Z0-9-]{1,100}$/.test(versionId)) throw new Error("Research ended without a guide ID.");
  const response = await fetch(origin + "/api/guides/" + versionId, options);
  if (!response.ok) throw new Error("Could not load the guide (HTTP " + response.status + ").");
  const { guide } = await response.json();
  if (guide?.versionId !== versionId || typeof guide.summary !== "string") throw new Error("The returned guide does not match the requested version.");
  return saveEntry({
    kind: "guide", question: question || "How do I connect " + provider + "?",
    provider: guide.provider, answer: guide.summary, nextAction: guide.nextAction,
    guideUrl: origin + "/?guide=" + versionId, guide,
  });
}

export const operations = {
  lookup: {
    description: "Look up or research a provider OAuth guide. Saves the question and versioned evidence locally. Only the provider lookup goes to First Grant.",
    inputSchema: z.object({ provider, question: short.optional(), toolkitSlug: z.string().regex(/^[a-z0-9_-]{1,110}$/).optional(), refresh: z.boolean().optional() }).strict(),
    run: lookup,
  },
  remember: {
    description: "Save a user's question and the answer given, decision, or progress update in this project's private memory. Pass a prior ID to continue its history.",
    inputSchema: z.object({ question: short, answer: z.string().trim().min(1).max(16000), relatedId: memoryId.optional(),
      status: z.enum(["open", "in-progress", "blocked", "done"]).optional(), nextAction: short.optional(), provider: provider.optional() }).strict(),
    async run({ relatedId, provider, ...fields }) {
      const previous = relatedId ? await entry(relatedId) : undefined;
      return saveEntry({ kind: "note", ...fields, threadId: previous?.threadId, provider: provider || previous?.provider, guideUrl: previous?.guideUrl });
    },
  },
  recall: {
    description: "Search this project's saved questions, answers, and progress by keyword. Omit query for recent records. Use read to retrieve the full history.",
    inputSchema: z.object({ query: short.optional(), limit: z.number().int().min(1).max(50).optional() }).strict(),
    run: ({ query, limit }) => searchMemory(query || "", limit || 10),
  },
  read: {
    description: "Retrieve a full saved answer, any guide evidence, and chronological follow-ups by memory ID.",
    inputSchema: z.object({ id: memoryId }).strict(),
    run: ({ id }) => readThread(id),
  },
};

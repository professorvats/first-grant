import { isIP } from "node:net";
import { directoryEntryByName, getDirectoryEntry } from "./directory-search";

function parsePublicQuery(raw: unknown) {
  if (typeof raw !== "string") throw new Error("Enter a provider name or its public website.");
  const query = raw.trim();
  if (!query || query.length > 256) throw new Error("Use a provider name or a short public website URL.");
  let publicQuery = query;
  if (/[./:@?#]/.test(query)) {
    let url: URL;
    try { url = new URL(/^[a-z][\w+.-]*:/i.test(query) ? query : `https://${query}`); }
    catch { throw new Error("Enter a valid public provider website."); }
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash ||
      !host.includes(".") || isIP(host) || host.startsWith("[") || /\.(?:local|localhost|internal|test|invalid)$/.test(host)) {
      throw new Error("Use a public HTTPS provider URL without credentials or query parameters.");
    }
    publicQuery = url.toString();
  } else if (!/^[\p{L}\p{N}][\p{L}\p{N} &+'’()_-]{0,79}$/u.test(query) || /^(localhost|intranet)$/i.test(query)) {
    throw new Error("Use an app name or a public HTTPS website.");
  }
  return publicQuery;
}

export function parseResearchInput(input: unknown) {
  if (!input || typeof input !== "object") throw new Error("Enter a provider name or its public website.");
  const value = input as Record<string, unknown>;
  const toolkit = typeof value.toolkitSlug === "string" ? getDirectoryEntry(value.toolkitSlug) : undefined;
  if (value.toolkitSlug !== undefined && !toolkit) {
    throw new Error("Choose an app from the OAuth directory or enter its official website.");
  }
  const query = toolkit?.name ?? parsePublicQuery(value.query);
  if (value.scenario !== undefined && (typeof value.scenario !== "string" || !/^[a-z0-9-]{1,90}$/i.test(value.scenario))) {
    throw new Error("Choose a setup option from the guide.");
  }
  const target = toolkit ?? (value.scenario === undefined ? directoryEntryByName(query) : undefined);
  return { query, toolkit: target, scenarioId: value.scenario as string | undefined, refresh: value.refresh === true };
}


export async function readResearchInput(request: Request) {
  const stream = request.body?.getReader();
  if (!stream) throw new Error("Enter a provider name or its public website.");
  const decoder = new TextDecoder();
  let body = "";
  let total = 0;
  while (true) {
    const part = await stream.read();
    if (part.done) break;
    total += part.value.byteLength;
    if (total > 4096) {
      await stream.cancel();
      throw new Error("Submit only the provider name or website.");
    }
    body += decoder.decode(part.value, { stream: true });
  }
  return parseResearchInput(JSON.parse(body + decoder.decode()));
}

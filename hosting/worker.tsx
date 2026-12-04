import { renderToString } from "react-dom/server.edge";
import { Page, type PageData } from "./page";
import { GET as bufferReturn } from "../src/app/api/buffer-return/route";
import { getGuide, listProviders } from "./store";
import { validGuideId, workspaceHref, workspaceLocation } from "../src/lib/workspace-location";
import { POST as bufferConnection } from "../src/app/api/guides/[versionId]/buffer-connection/route";
import { POST as checkConnection } from "../src/app/api/guides/[versionId]/connection-check/route";
import { POST as checkGuide } from "../src/app/api/guides/[versionId]/agent/route";
import { GET as readGuide } from "../src/app/api/guides/[versionId]/route";
import { GET as list } from "../src/app/api/providers/route";
import { POST as research } from "../src/app/api/research/route";
import { assets, jsPath, cssPath } from "site:assets";

function asset(path: string): Response | null {
  if (!Object.hasOwn(assets, path)) return null;
  const file = assets[path];
  const body = file.binary ? Uint8Array.from(atob(file.data), char => char.charCodeAt(0)) : file.data;
  return new Response(body, { headers: {
    "Content-Type": file.type, "Cache-Control": path.startsWith("/assets/") ? "public,max-age=31536000,immutable" : "public,max-age=3600",
    "X-Content-Type-Options": "nosniff",
  } });
}

async function serve(request: Request) {
  const url = new URL(request.url);
  const { pathname } = url;
  if (pathname === "/api/buffer-return" && request.method === "GET") return bufferReturn();
  if (request.method === "POST" && pathname === "/api/research") return research(request);
  const agent = /^\/api\/guides\/([a-zA-Z0-9-]{1,100})\/(agent|connection-check|buffer-connection)\/?$/.exec(pathname);
  if (agent) {
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
    const actions = { "connection-check": checkConnection, "buffer-connection": bufferConnection, agent: checkGuide };
    const action = actions[agent[2] as keyof typeof actions];
    return action(request, { params: Promise.resolve({ versionId: agent[1] }) });
  }
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  if (pathname === "/api/providers") return list(request);
  const api = /^\/api\/guides\/([a-zA-Z0-9-]{1,100})\/?$/.exec(pathname);
  if (api) return readGuide(request, { params: Promise.resolve({ versionId: api[1] }) });
  if (pathname.startsWith("/api/")) return Response.json({ error: "Unknown endpoint" }, { status: 404 });
  const file = asset(pathname);
  if (file) return file;
  const legacy = /^\/g\/([a-zA-Z0-9-]{1,100})\/?$/.exec(pathname);
  if (legacy) return Response.redirect(new URL(workspaceHref("guide", legacy[1]), url).href, 308);
  const notFound = pathname !== "/";
  if (notFound && !request.headers.get("accept")?.includes("text/html")) return new Response("Not found", { status: 404 });
  const { view, guideId } = notFound ? { view: "guide" as const, guideId: "missing" } : workspaceLocation(url.searchParams);
  const [providers, guide] = await Promise.all([listProviders(), guideId && validGuideId(guideId) ? getGuide(guideId) : null]);
  const data: PageData = { view, guideId: guideId ?? undefined, providers, guide };
  const title = guide ? guide.provider + " OAuth guide · First Grant" : view === "process" ? "OAuth process · First Grant" : "First Grant · OAuth setup workspace";
  const escapedTitle = title.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const bootstrap = JSON.stringify(data).replace(/</g, "\\u003c");
  const markup = renderToString(<Page data={data} />);
  const html = `<!doctype html><html lang="en" class="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapedTitle}</title><meta name="description" content="Find an evidence-backed OAuth setup checklist, approval timelines, and the next step for your integration."><link rel="icon" href="/icon.svg"><link rel="stylesheet" href="${cssPath}"></head><body><div id="app">${markup}</div><script type="application/json" id="initial-page">${bootstrap}</script><script type="module" src="${jsPath}"></script></body></html>`;
  return new Response(request.method === "HEAD" ? null : html, { status: notFound ? 404 : 200, headers: {
    "Content-Type": "text/html;charset=utf-8", "Cache-Control": "no-cache", "Referrer-Policy": "strict-origin-when-cross-origin",
  } });
}

export default {
  async fetch(request: Request) {
    try { return await serve(request); }
    catch (error) {
      console.error("First Grant request failed", error instanceof Error ? error.name : "Error");
      return new Response("First Grant is temporarily unavailable. Try again shortly.", { status: 503 });
    }
  },
};

import { renderToString } from "react-dom/server.edge";
import { Page, type PageData } from "./page";
import { getGuide, listProviders } from "./store";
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

async function pageData(path: string): Promise<PageData> {
  if (path === "/") return { page: "home", providers: await listProviders() };
  const match = /^\/g\/([\w-]{1,128})\/?$/.exec(path);
  if (match) {
    const guide = await getGuide(match[1]);
    if (guide) {
      const variants = (await listProviders(guide.slug)).find(provider => provider.slug === guide.slug);
      return { page: "guide", guide, scenarios: variants?.scenarios ?? [] };
    }
  }
  return { page: "missing" };
}

async function serve(request: Request) {
  const { pathname } = new URL(request.url);
  if (request.method === "POST" && pathname === "/api/research") return research(request);
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  if (pathname === "/api/providers") return list(request);
  if (pathname.startsWith("/api/")) return Response.json({ error: "Unknown endpoint" }, { status: 404 });
  const file = asset(pathname);
  if (file) return file;
  const data = await pageData(pathname);
  const title = data.page === "guide" ? data.guide.provider + " OAuth guide · First Grant" : "First Grant — OAuth setup guides";
  const escapedTitle = title.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const bootstrap = JSON.stringify(data).replace(/</g, "\\u003c");
  const markup = renderToString(<Page data={data} />);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapedTitle}</title><meta name="description" content="Find an evidence-backed OAuth setup checklist, approval timelines, and the next step for your integration."><link rel="icon" href="/icon.svg"><link rel="stylesheet" href="${cssPath}"></head><body><div id="app">${markup}</div><script type="application/json" id="initial-page">${bootstrap}</script><script type="module" src="${jsPath}"></script></body></html>`;
  return new Response(request.method === "HEAD" ? null : html, { status: data.page === "missing" ? 404 : 200, headers: {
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

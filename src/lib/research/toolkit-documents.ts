import type { DirectoryResearchTarget } from "../directory-types";
import type { Source } from "../types";
import { type Doc, parseDoc, rankLink } from "./document";
import { collectEvidence, type Fact } from "./evidence";
import { gatherDocs, resolveProvider } from "./discovery";
import { download, publicUrl, siteOf } from "./network";

const docsHost = "docs.composio.dev";
const docsOrigin = "https://" + docsHost;
const managedDirectory = docsOrigin + "/toolkits/managed-auth";
const configManual =
  docsOrigin + "/docs/authentication/custom-app-vs-managed-app";
const ownToolsManual =
  docsOrigin + "/docs/authentication/managed-auth-for-custom-tools";

// A shared identity service or API host alone cannot identify the product being integrated.
// These entry points are pointers; every provider claim still needs a retrieved passage.
const officialEntries: Record<string, string> = {
  todoist: "https://developer.todoist.com/llms.txt",
  googlecalendar: "https://developers.google.com/workspace/calendar/api/auth",
  googledocs: "https://developers.google.com/workspace/docs/api/auth",
  googledrive:
    "https://developers.google.com/workspace/drive/api/guides/api-specific-auth",
  googlesheets: "https://developers.google.com/workspace/sheets/api/scopes",
  gmail: "https://developers.google.com/workspace/gmail/api/auth/scopes",
  microsoft_entra_id:
    "https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app",
  microsoft_teams:
    "https://learn.microsoft.com/en-us/graph/teams-concept-overview",
  github:
    "https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app",
  slack: "https://docs.slack.dev/authentication/installing-with-oauth/",
  dropbox: "https://docs.dropboxapi.com/dropbox-api/docs/oauth",
  figma: "https://developers.figma.com/docs/rest-api/oauth-endpoints/",
};

export const documentUrls = { managedDirectory, configManual, ownToolsManual };
const sharedSites = new Set([
  "google.com",
  "googleapis.com",
  "microsoft.com",
  "microsoftonline.com",
  "azure.com",
  "atlassian.com",
  "salesforce.com",
  "adobe.com",
  "amazon.com",
]);

function shortText(value: string) {
  const words = value.trim().split(/\s+/);
  return words.length <= 24
    ? words.join(" ")
    : words.slice(0, 24).join(" ") + "…";
}

export type ToolkitPage = {
  methods: string[];
  managed: boolean;
  operation?: { title: string; slug: string };
  setup?: Doc["blocks"][number];
  links: Doc["links"];
};

export function parseToolkitPage(
  slug: string,
  url: string,
  body: string,
): ToolkitPage | undefined {
  const header = body.split(/^## (?:Tools|Triggers)\b/m, 1)[0];
  const id = header.match(/^- \*\*Slug:\*\* `([a-z0-9_-]+)`\s*$/im)?.[1];
  const auth = header.match(/^- \*\*Auth:\*\* (.+)$/m)?.[1];
  const managed = header.match(
    /^- \*\*Composio-managed OAuth available\?\*\* (Yes|No)\s*$/im,
  )?.[1];
  if (id?.toLowerCase() !== slug || !auth || !managed) return;
  const faq = parseDoc(url, header, "text/markdown");
  const setup = faq.blocks.find(
    ({ heading, text }) =>
      /create the .* (?:app|client)|register .* app/i.test(heading) &&
      /(?:open|sign in|navigate|go to|visit|register)/i.test(text) &&
      !/Composio dashboard/i.test(text),
  );
  const tools = [
    ...body.matchAll(
      /^### (.+)\r?\n\s*\*\*Slug:\*\* `([A-Z0-9_]+)`\s*\r?\n([^\n]*)/gm,
    ),
  ]
    .map(([, title, name, description]) => ({
      title: title.trim(),
      slug: name,
      description,
    }))
    .filter(
      ({ title, slug: name, description }) =>
        name.startsWith(slug.toUpperCase().replace(/-/g, "_") + "_") &&
        /^(?:get|list|retrieve|who am i)\b/i.test(title) &&
        !/secret|credential|password|token|api key|audit|deleted|deprecat|download|export|checkout|authorization url|signed url|upload|signing|invite|(?:^|\W)(?:create|send|delete|generate|issue|rotate|revoke|update|remove|start|activate|execute)(?:\W|$)/i.test(
          title,
        ) &&
        !/\b(?:creat(?:e|es)|sends?|deletes?|revokes?|mutates?|modifies|updates?|rotates?|enqueues?|issues?)\b/i.test(
          description.split(/(?<=[.!?])\s/)[0],
        ),
    )
    .map((op) => ({
      ...op,
      score:
        /(?:current|authenticated|signed.in) (?:user|account)|my profile|who am i/i.test(
          op.title,
        )
          ? 4
          : /^list (?:events|calendars|projects|files|boards|messages)$/i.test(
                op.title,
              )
            ? 3
            : /^list /i.test(op.title)
              ? 2
              : 1,
    }))
    .sort((a, b) => b.score - a.score || a.title.length - b.title.length);
  return {
    methods: auth.split(",").map((s) => s.trim().toUpperCase()),
    managed: /^yes$/i.test(managed),
    operation: tools[0],
    setup,
    links: faq.links,
  };
}

export async function readToolkitDocuments(
  target: DirectoryResearchTarget,
  signal: AbortSignal,
) {
  const canonical = docsOrigin + "/toolkits/" + target.slug;
  const get = async (url: string) => {
    try {
      return (
        await download(url + ".md", signal, (u) => u.hostname === docsHost)
      ).body;
    } catch {
      signal.throwIfAborted();
      return "";
    }
  };
  const [body, directory, config, connect] = await Promise.all(
    [canonical, managedDirectory, configManual, ownToolsManual].map(get),
  );
  const page = parseToolkitPage(target.slug, canonical, body);
  const configLine = config
    .split(/\r?\n/)
    .find((line) =>
      /^For OAuth toolkits, the dashboard shows the redirect URI/i.test(line),
    );
  const connectLine = connect
    .split(/\r?\n/)
    .find((line) => /send the Connect Link to the browser/i.test(line));
  const ownershipLine = directory
    .split(/\r?\n/)
    .find((line) =>
      /^If .*composio_managed_auth_schemes.* contains/i.test(line),
    );
  const directoryLine =
    ownershipLine?.split(/(?<=[.!?])\s+/)[target.mode === "managed" ? 0 : 1];
  return { canonical, page, configLine, connectLine, directoryLine };
}
export type ToolkitDocuments = Awaited<ReturnType<typeof readToolkitDocuments>>;

export function source(
  id: string,
  title: string,
  url: string,
  section: string,
  excerpt: string,
  checkedAt: string,
): Source {
  return { id, title, url, section, excerpt: shortText(excerpt), checkedAt };
}

// Only follow public documentation links. An authorization endpoint is not documentation.
function isDocPath(url: URL) {
  return (
    !/\/(?:login|sign[-_]?in|oauth2?\/(?:authorize|token)|authorize|token|callback|consent|logout|revoke)(?:\/|$)/i.test(
      url.pathname,
    ) && !/^(?:login|accounts|auth|mcp)\./i.test(url.hostname)
  );
}

export async function providerPassages(
  target: DirectoryResearchTarget,
  docs: ToolkitDocuments,
  signal: AbortSignal,
  checkedAt: string,
) {
  const curated = officialEntries[target.slug];
  const declared = target.providerUrl && publicUrl(target.providerUrl);
  const start = curated ? publicUrl(curated) : declared || undefined;
  if (!start) {
    const budget = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
    try {
      const identity = await resolveProvider(target.name, budget);
      if (!sharedSites.has(identity.site)) {
        const { pages } = await gatherDocs(identity, () => {}, budget);
        return { site: identity.site, pages, facts: collectEvidence(pages, checkedAt) };
      }
    } catch { signal.throwIfAborted(); }
    return { site: undefined, pages: [] as Doc[], facts: [] as Fact[] };
  }
  const site = siteOf(start);
  const shared = sharedSites.has(site);
  const allowed = (url: URL) => siteOf(url) === site && isDocPath(url);
  const officialLinks =
    docs.page?.links.filter((l) => {
      const url = publicUrl(l.url);
      return url && allowed(url) && rankLink(url.href, l.title) >= 4;
    }) ?? [];
  // On suite domains keep only curated product entry points and specific references
  // from this exact toolkit. Generic navigation on a suite can lead to sibling APIs.
  const targets = new Set<string>();
  if (target.slug === "slack" && site === "slack.dev") targets.add("https://docs.slack.dev/app-management/distribution/");
  if (
    (curated ||
      !shared ||
      isProductReference({ title: "", url: start.href }, target)) &&
    allowed(start)
  )
    targets.add(start.href);
  for (const link of officialLinks.sort(
    (a, b) => rankLink(b.url, b.title) - rankLink(a.url, a.title),
  )) {
    if (targets.size >= 3) break;
    if (!shared || isProductReference(link, target)) targets.add(link.url);
  }
  const pages: Doc[] = [];
  const fetchPage = async (url: string) => {
    try {
      const r = await download(url, signal, allowed);
      const doc = parseDoc(r.url, r.body, r.mime);
      if ((doc.blocks.length || doc.links.length || doc.api) && !pages.some((p) => p.url === doc.url))
        pages.push(doc);
    } catch {
      signal.throwIfAborted();
    }
  };
  await Promise.all([...targets].map(fetchPage));
  if (!shared) {
    const policy = pages.flatMap(p => p.links).filter(l => {
      const url = publicUrl(l.url);
      return url && allowed(url) && /app.management\/distribution|app distribution|app lifecycle.*distribution|publish.*app|submitting.*marketplace/i.test(l.url + " " + l.title);
    }).sort((a,b) => a.url.length - b.url.length)[0];
    const follow = pages
      .flatMap((p) => p.links)
      .filter((l) => {
        const url = publicUrl(l.url);
        return (
          url &&
          allowed(url) &&
          !targets.has(url.href) &&
          rankLink(url.href, l.title) >= 7
        );
      })
      .sort((a, b) => rankLink(b.url, b.title) - rankLink(a.url, a.title));
    const resource = docs.page?.operation?.title.replace(/^(?:list|get|retrieve)\s+(?:all\s+)?/i, "").toLowerCase();
    const links = pages.flatMap(p => p.links).filter(l => {
      const url = publicUrl(l.url);
      return url && allowed(url) && !targets.has(url.href);
    });
    const byTitle = (test: (s: string) => boolean) => links.filter(l => test(l.title.toLowerCase()))
      .sort((a, b) => a.url.length - b.url.length)[0]?.url;
    const references = [byTitle(t => t === "openapi specification"), byTitle(t => t === resource), byTitle(t => t === "authorization")];
    const urls = new Set([...(policy ? [policy.url] : []), ...references.filter((s): s is string => !!s), ...follow.map(l => l.url)]);
    await Promise.all([...urls].slice(0, 3).map(fetchPage));
  }
  const facts = collectEvidence(pages, checkedAt).filter(
    (f) =>
      /oauth|authoriz|authenticat|permission|scope|app registration|register.{0,12}app|distribution|marketplace/i.test(
        f.title + " " + f.section + " " + new URL(f.url).pathname,
      ) && !/sign in with|single.sign.on|provider login/i.test(f.title),
  );
  return { site, pages, facts };
}

function isProductReference(
  link: Doc["links"][number],
  target: DirectoryResearchTarget,
) {
  const terms = target.name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (t) =>
        t.length > 2 &&
        !/^(?:google|microsoft|adobe|amazon|salesforce|cloud|api|app|service|tools|for|the|and)$/.test(
          t,
        ),
    );
  const text = (link.title + " " + new URL(link.url).pathname).toLowerCase();
  return terms.some((t) => text.includes(t));
}

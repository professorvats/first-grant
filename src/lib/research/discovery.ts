import { extractOfficial, openAiSearch } from "./hosted-search";
import { download, publicUrl, siteOf } from "./network";
import { parseDoc, rankLink, type Doc } from "./document";

export type Identity = {
  name: string;
  site: string;
  entry: URL;
  slug?: string;
  displayDomain?: string;
};
export class ProviderIdentityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderIdentityError";
  }
}
// These identify catalog products on shared domains. Their guide content is still retrieved live.
const knownProviders = [
  {
    name: "Google Drive",
    site: "google.com",
    displayDomain: "drive.google.com",
    slug: "google-drive",
    entry:
      "https://developers.google.com/workspace/drive/api/guides/api-specific-auth",
    aliases: ["google drive", "google-drive", "drive.google.com"],
  },
  {
    name: "Gmail",
    site: "google.com",
    displayDomain: "mail.google.com",
    slug: "gmail",
    entry: "https://developers.google.com/workspace/gmail/api/auth/scopes",
    aliases: ["gmail", "mail.google.com", "gmail.com"],
  },
  {
    name: "Notion",
    site: "notion.com",
    displayDomain: "notion.com",
    slug: "notion",
    entry: "https://developers.notion.com/guides/authorization/overview",
    aliases: ["notion", "notion.com", "notion.so"],
  },
  {
    name: "Linear",
    site: "linear.app",
    displayDomain: "linear.app",
    slug: "linear",
    entry: "https://linear.app/developers/oauth-2-0-authentication",
    aliases: ["linear", "linear.app"],
  },
];
type Link = { url: string; title: string };

function compactName(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

async function wiki(params: Record<string, string>, signal: AbortSignal) {
  const url = new URL("https://www.wikidata.org/w/api.php");
  url.search = new URLSearchParams({ ...params, format: "json" }).toString();
  const response = await fetch(url, {
    headers: {
      "User-Agent": "FirstGrant/1.0 (OAuth provider website discovery)",
    },
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
  });
  if (!response.ok)
    throw new ProviderIdentityError(
      "Provider directory unavailable. Enter the provider website to continue.",
    );
  return response.json();
}

export async function resolveProvider(
  query: string,
  signal: AbortSignal,
): Promise<Identity> {
  const input = query.trim();
  const alias = input
    .toLowerCase()
    .replace(/^https?:\/\/(?:www\.)?|^www\./, "")
    .replace(/\/$/, "");
  if (alias === "google" || alias === "google.com")
    throw new ProviderIdentityError(
      "Which Google API do you need? Enter Google Drive, Gmail, or the product’s official developer-docs URL.",
    );
  const known = knownProviders.find((p) => p.aliases.includes(alias));
  if (known) return { ...known, entry: new URL(known.entry) };
  if (/[:./]/.test(input) && !input.includes(" ")) {
    const url = publicUrl(/^\w+:/.test(input) ? input : "https://" + input);
    if (!url)
      throw new ProviderIdentityError(
        "Enter a public provider name or HTTPS website.",
      );
    url.search = "";
    const site = siteOf(url);
    const word = site.split(".")[0];
    return {
      name: word.charAt(0).toUpperCase() + word.slice(1),
      entry: url,
      site,
    };
  }
  if (!input || input.length > 100 || !/^[\p{L}\p{N} .&'()+_-]+$/u.test(input))
    throw new ProviderIdentityError(
      "Enter a provider name or public HTTPS website.",
    );
  const page = await wiki(
    { action: "wbsearchentities", search: input, language: "en", limit: "10" },
    signal,
  );
  type EntityMatch = { id: string; label: string; description?: string };
  const compatible: EntityMatch[] = (page.search ?? []).filter(
    (item: EntityMatch) => compactName(item.label) === compactName(input),
  ).slice(0, 10);
  if (compatible.length) {
    const entities = await wiki(
      {
        action: "wbgetentities",
        ids: compatible
          .map(item => item.id)
          .join("|"),
        props: "claims",
      },
      signal,
    );
    const candidates: Identity[] = [];
    for (const item of compatible) {
      const claims = entities.entities?.[item.id]?.claims?.P856 ?? [];
      for (const statement of claims) {
        const raw = statement.mainsnak?.datavalue?.value;
        if (typeof raw !== "string" || statement.rank === "deprecated")
          continue;
        const url = publicUrl(raw.replace(/^http:/, "https:"));
        if (!url) continue;
        const site = siteOf(url);
        // Some exact products are described by their function ("chess server", "Git forge").
        // An official website whose registered domain matches the product also establishes identity.
        const brandedSite = compactName(site.split(".")[0]) === compactName(input);
        const product = /software|company|application|\bapps?\b|service|tool|platform|website|product|business|organization|network|collaboration/i.test(item.description ?? "");
        if ((!product && !brandedSite) || candidates.some(i => i.site === site)) continue;
        candidates.push({ name: item.label, site, entry: url });
      }
    }
    if (candidates.length === 1) return candidates[0];
    if (candidates.length > 1)
      throw new ProviderIdentityError(
        "Several providers match. Research a specific website: " +
          candidates
            .map((i) => i.site)
            .slice(0, 3)
            .join(", ") +
          ".",
      );
  }
  throw new ProviderIdentityError(
    "We could not confirm the provider's identity. Enter its website or official developer documentation URL.",
  );
}

async function searchProvider(
  site: string,
  review: boolean,
  signal: AbortSignal,
): Promise<Link[]> {
  const key = process.env.TAVILY_API_KEY;
  if (!key) return review ? openAiSearch(site, signal) : [];
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
    body: JSON.stringify({
      query: review
        ? site +
          " developer OAuth app external distribution app approval production review timeline"
        : site +
          " developer register OAuth app create OAuth client redirect authorize external users",
      include_domains: [site],
      max_results: 5,
      search_depth: "basic",
    }),
  });
  if (!response.ok) return [];
  const data = await response.json();
  return (data.results ?? []).map((row: { url: string; title: string }) => ({
    url: row.url,
    title: row.title,
  }));
}

export async function gatherDocs(
  identity: Identity,
  event: (s: string) => void,
  signal: AbortSignal,
) {
  const extra = new Set<string>();
  const manuals = new Set<string>();
  const allowed = (url: URL) =>
    siteOf(url) === identity.site || extra.has(url.hostname) || manuals.has(url.href);
  const visited = new Set<string>();
  const pages: Doc[] = [];
  const candidates = new Map<string, Link>();
  const add = (link: Link) => {
    const url = publicUrl(link.url);
    if (!url || !allowed(url)) return;
    for (const key of [...url.searchParams.keys()])
      if (/^utm_|^_/.test(key)) url.searchParams.delete(key);
    if (
      url.search ||
      (/^\/[a-z]{2}(?:-[a-z]{2})?\//i.test(url.pathname) &&
        !/^\/en(?:-us)?\//i.test(url.pathname))
    )
      return;
    candidates.set(url.href, { ...link, url: url.href });
  };
  const getPage = async (value: string, identityEntry = false) => {
    const url = publicUrl(value);
    if (!url || !allowed(url) || visited.has(url.href)) return;
    visited.add(url.href);
    try {
      const result = await download(url.href, signal, allowed);
      if (pages.some((page) => page.url === result.url)) return;
      const page = parseDoc(result.url, result.body, result.mime);
      if (!page.blocks.length && !page.links.length && !page.api) return;
      pages.push(page);
      if (
        identityEntry ||
        (siteOf(new URL(page.url)) === identity.site &&
          /^\/(?:developers?|docs)(?:\/|$)/.test(new URL(page.url).pathname))
      ) {
        for (const link of page.links) {
          const target = publicUrl(link.url);
          if (link.currentManual && target && !target.search) manuals.add(target.href);
          if (
            !target ||
            !/^(?:developer(?:s| docs| portal| platform)?|api documentation|api reference|api docs|documentation|developer documentation)$/i.test(
              link.title.trim(),
            )
          )
            continue;
          // A provider's own navigation can designate a separately hosted developer portal.
          extra.add(target.hostname);
          if (siteOf(target) !== identity.site)
            add({
              url: target.origin + "/llms.txt",
              title: "Developer documentation",
            });
        }
      }
      page.links.forEach(add);
      if (
        /oauth|authoriz|app review|register.*app/i.test(
          page.title + " " + new URL(page.url).pathname,
        )
      )
        event(
          "Opened " +
            page.title.slice(0, 85) +
            " on " +
            new URL(page.url).hostname +
            ".",
        );
    } catch {
      signal.throwIfAborted();
    }
  };
  const search = async (review: boolean) => {
    try {
      (await searchProvider(identity.site, review, signal)).forEach(add);
    } catch {
      signal.throwIfAborted();
    }
  };
  const pick = (count: number, review = false) =>
    [...candidates.values()]
      .filter((l) => !visited.has(l.url))
      .map((l) => ({ link: l, score: rankLink(l.url, l.title, review) }))
      .filter((l) => l.score >= 2)
      .sort(
        (a, b) => b.score - a.score || a.link.url.length - b.link.url.length,
      )
      .slice(0, count)
      .map((l) => l.link.url);
  const origins = [
    new URL(identity.entry).origin,
    ...["developers", "developer", "docs"].map(
      (sub) => "https://" + sub + "." + identity.site,
    ),
  ];
  await Promise.all([
    search(false),
    getPage(identity.entry.href, true),
    // The documentation home can expose a provider guide even without an llms.txt index.
    getPage("https://docs." + identity.site + "/"),
    ...Array.from(new Set(origins)).map((base) => getPage(base + "/llms.txt")),
  ]);
  const developerHubs = [...candidates.values()]
    .filter((l) =>
      /^(developer(s| portal| platform| documentation)?|API documentation|API docs|documentation|API reference)$/i.test(
        l.title,
      ),
    )
    .slice(0, 2)
    .map((l) => l.url);
  await Promise.all(
    [
      ...new Set([
        ...pick(3),
        ...developerHubs,
        ...(pick(1).length ? [] : origins.slice(1, 3)),
      ]),
    ]
      .slice(0, 5)
      .map((u) => getPage(u)),
  );
  await Promise.all(pick(4).map((u) => getPage(u)));
  return {
    pages,
    followup: async (missingSetup: string[] = []) => {
      if (missingSetup.length) {
        const topics: Record<string, RegExp> = {
          registration: /register|getting.started|app.management|create.*app/i,
          consent: /authoriz|grant|consent/i,
          exchange: /oauth|code.flow|access.token/i,
          test: /current.user|verify.credentials|first.*request|\/me\b|quickstart/i,
        };
        const links = [...candidates.values()].filter(l => !visited.has(l.url));
        const targets = missingSetup.flatMap(kind => {
          const link = links.filter(l => topics[kind]?.test(l.title + " " + l.url))
            .sort((a, b) => rankLink(b.url, b.title) - rankLink(a.url, a.title))[0];
          return link ? [link.url] : [];
        });
        await Promise.all([...new Set([...manuals, ...targets])].slice(0, 5).map(u => getPage(u)));
      }
      await search(true);
      const chosen = pick(3, true);
      await Promise.all(chosen.map((u) => getPage(u)));
      const unavailable = chosen.filter(
        (url) => !pages.some((p) => p.url === url && p.blocks.length > 2),
      );
      try {
        for (const result of await extractOfficial(unavailable, signal)) {
          const page = parseDoc(
            result.url,
            result.raw_content,
            "text/markdown",
          );
          if (page.blocks.length) {
            pages.push(page);
            event(
              "Extracted official documentation from " +
                new URL(page.url).hostname +
                ".",
            );
          }
        }
      } catch {
        signal.throwIfAborted();
      }
    },
  };
}

#!/usr/bin/env node
/**
 * Refresh the public OAuth directory. Run "node scripts/sync-oauth-directory.mjs".
 * Composio's managed-auth-list component reads /data/toolkits.json and filters on OAuth.
 * We additionally compare every row to the published Markdown table before replacing
 * our snapshot. No Composio account, API key, or vendor credentials are used.
 */
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { getDomain } from "tldts";

const source = "https://docs.composio.dev/data/toolkits.json";
const directoryUrl = "https://docs.composio.dev/toolkits/managed-auth";
const faqRepo = "https://api.github.com/repos/ComposioHQ/composio";
const destination = fileURLToPath(
  new URL("../src/data/composio-directory.json", import.meta.url),
);
const userAgent = "FirstGrant/1.0 (public OAuth directory refresh)";
const githubHeaders = {
  "User-Agent": userAgent,
  Accept: "application/vnd.github+json",
};

// The feed omits a vendor website field. These relationships constrain which literal
// guide links we can adopt when a product's brand and publisher's domain differ.
function trustedVendor(slug, hostname) {
  const domain = getDomain(hostname, { allowPrivateDomains: true });
  if (!domain) return false;
  const brand = domain.split(".")[0].replace(/[^a-z0-9]/g, "");
  const normalized = slug.replace(/_mcp$/, "").replace(/[^a-z0-9]/g, "");
  if (brand.length >= 3 && normalized === brand) return true;
  const family = [
    [/^(google|gmail$|youtube$|notebook_lm$)/, ["google.com"]],
    [
      /^(microsoft_|azure_|dynamics365$|excel$|one_drive$|onenote$|outlook$|share_point$|sharepoint_graph$)/,
      ["microsoft.com", "azure.com"],
    ],
    [/^(bitbucket|jira|confluence)$/, ["atlassian.com", "bitbucket.org"]],
    [/^zoho(?:_|$)/, ["zoho.com", "bigin.com"]],
    [/^slack(?:bot)?$/, ["slack.com", "slack.dev"]],
    [/^twitter$/, ["x.com"]],
    [/^highlevel_location$/, ["gohighlevel.com"]],
    [/^notion$/, ["notion.so", "notion.com"]],
    [/^facebook$/, ["facebook.com"]],
  ];
  return family.some(
    ([matcher, domains]) => matcher.test(slug) && domains.includes(domain),
  );
}

// Public, first-party instructions checked on 2026-12-04. These improve on generic
// sign-in screens and replace monday.com's retired developer portal path (HTTP 404).
const reviewedProviderDocs = new Map(
  Object.entries({
    asana: "https://developers.asana.com/docs/oauth",
    buffer: "https://developers.buffer.com/guides/authentication.html",
    github:
      "https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app",
    gitlab: "https://docs.gitlab.com/integration/oauth_provider/",
    linear: "https://linear.app/developers/oauth-app-manifests",
    notion: "https://developers.notion.com/guides/authorization/overview",
    monday: "https://developer.monday.com/apps/docs/oauth",
    figma: "https://developers.figma.com/docs/rest-api/authentication/",
    discord: "https://docs.discord.com/developers/topics/oauth2",
    twitch: "https://dev.twitch.tv/docs/authentication/register-app/",
  }),
);
function vendorHint(row, faq) {
  if (reviewedProviderDocs.has(row.slug))
    return reviewedProviderDocs.get(row.slug);
  const candidates = [];
  const consider = (raw, label, origin) => {
    let url;
    try {
      url = new URL(raw.replace(/[.,;:’”']+$/, ""));
    } catch {
      return;
    }
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !trustedVendor(row.slug, url.hostname)
    )
      return;
    if (
      /[\x00-\x20<>{}|\x60\\]/.test(raw) ||
      /(?:localhost|example|contoso|customer|sandbox|yourorg|^acme\.|^test\.|company-\d|wd\d+-impl-|myorg)/i.test(
        url.hostname,
      )
    )
      return;
    if (
      /@|\.png$|\.svg$|\.{2,}/.test(url.pathname) ||
      [...url.searchParams.keys()].some(
        (k) => !["view", "hl", "locale"].includes(k),
      ) ||
      /api.?keys?|\/keys\b|account\/tokens|oauth2?\/(?:authorize|token)\b|v\d+\.\d+|\/releases\/|\/terms|\/privacy|\d{6,}|\/blob\//i.test(
        url.pathname,
      )
    )
      return;
    const text = (url.pathname + " " + label).toLowerCase();
    const devHost =
      /^(?:developers?|docs|learn|support|help|developer-api)\./.test(
        url.hostname,
      );
    let rank = 0;
    if (devHost) rank += 4;
    if (/oauth|authorization|authentication|scope|app registration/.test(text))
      rank += 6;
    if (
      /developer|documentation|app console|developer portal|app management|integration/.test(
        text,
      )
    )
      rank += 4;
    if (
      /(?:console|portal)\./.test(url.hostname) ||
      /dashboard|\/apps\b/.test(text)
    )
      rank += 1;
    const productWords = row.name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(
        (word) =>
          word.length > 2 &&
          ![
            "google",
            "microsoft",
            "azure",
            "mcp",
            "api",
            "cloud",
            "for",
            "the",
          ].includes(word),
      );
    if (
      productWords.some((word) =>
        url.pathname.toLowerCase().includes("/" + word),
      )
    )
      rank += 6;
    if (
      /oauth|authorization|authentication|scope/.test(
        url.pathname.toLowerCase(),
      )
    )
      rank += 2;
    if (
      /developer console|developer hub|developer dashboard|your apps|api settings/.test(
        label.toLowerCase(),
      )
    )
      rank += 3;
    if (
      /deprecated|release notes|billing|rotation|error|security\/|\breference\/v[1-9]/.test(
        text,
      )
    )
      rank -= 3;
    // Generic endpoints and example resource URLs in tool descriptions aren't entry points.
    if (origin === "feed" && (!devHost || rank < 4)) return;
    if (origin === "faq" && !rank && url.pathname !== "/") return;
    url.hash = "";
    candidates.push({ url: url.href, rank, origin });
  };
  for (const m of faq.matchAll(/(?<!!)\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/g))
    consider(m[2], m[1], "faq");
  for (const m of faq.matchAll(/https:\/\/[^\s<>\x22\x27\x60\])]+/g)) {
    if (!candidates.some((c) => c.url === m[0])) consider(m[0], "", "faq");
  }
  for (const tool of row.tools ?? []) {
    const description =
      typeof tool.description === "string" ? tool.description : "";
    for (const m of description.matchAll(/https:\/\/[^\s<>\x22\x27\x60\])]+/g))
      consider(m[0], "", "feed");
  }
  // Authored FAQs take priority over operational endpoint references.
  candidates.sort(
    (a, b) =>
      Number(b.origin === "faq") - Number(a.origin === "faq") ||
      b.rank - a.rank ||
      a.url.localeCompare(b.url),
  );
  return candidates[0]?.url;
}

export function directoryRows(markdown) {
  const expected = { managed: undefined, custom: undefined };
  const rows = new Map();
  let group;
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith("## ")) {
      const head =
        /^## (Composio-managed OAuth available|Bring your own OAuth app) \((\d+)\)\s*$/.exec(
          line,
        );
      group =
        head?.[1] === "Composio-managed OAuth available"
          ? "managed"
          : head
            ? "custom"
            : undefined;
      if (group) expected[group] = Number(head[2]);
    }
    if (!group || !line.startsWith("| [")) continue;
    const row =
      /^\| \[(.+?)\]\(\/toolkits\/([a-z0-9_-]+)\.md\) \| `([A-Z0-9_-]+)` \|\s*$/.exec(
        line,
      );
    if (!row || row[2] !== row[3].toLowerCase() || rows.has(row[2]))
      throw new Error("Unexpected or duplicate public directory row: " + line);
    rows.set(row[2], { name: row[1], mode: group });
  }
  for (const mode of ["managed", "custom"]) {
    const count = [...rows.values()].filter((row) => row.mode === mode).length;
    if (!count || count !== expected[mode])
      throw new Error("Incomplete " + mode + " directory table.");
  }
  return rows;
}

export function buildDirectory(
  toolkits,
  markdown,
  faqs,
  checkedAt,
  faqRevision,
) {
  const expected = directoryRows(markdown);
  if (!Array.isArray(toolkits))
    throw new Error("Unexpected toolkit feed format.");
  const entries = [];
  const seen = new Set();
  for (const row of toolkits) {
    if (!Array.isArray(row.authSchemes))
      throw new Error("Toolkit metadata missing authSchemes.");
    const oauthMethods = row.authSchemes.filter((method) =>
      method.toUpperCase().includes("OAUTH"),
    );
    if (!oauthMethods.length) continue;
    if (seen.has(row.slug))
      throw new Error("Duplicate toolkit in feed: " + row.slug);
    seen.add(row.slug);
    const managedMethods = (row.composioManagedAuthSchemes ?? []).filter(
      (method) => method.toUpperCase().includes("OAUTH"),
    );
    // A future mixed-scheme case deserves a fresh check of upstream semantics.
    if (!managedMethods.every((method) => oauthMethods.includes(method)))
      throw new Error("Unknown managed OAuth method: " + row.slug);
    const mode = managedMethods.length ? "managed" : "custom";
    const published = expected.get(row.slug);
    if (!published || published.mode !== mode || published.name !== row.name)
      throw new Error(
        "Feed differs from published directory for " +
          row.slug +
          ". Retry after source updates settle.",
      );
    const toolkitUrl = "https://docs.composio.dev/toolkits/" + row.slug;
    const providerUrl = vendorHint(row, faqs.get(row.slug) ?? "");
    entries.push({
      slug: row.slug,
      name: row.name,
      mode,
      oauthMethods,
      managedMethods,
      toolkitUrl,
      ...(providerUrl ? { providerUrl } : {}),
    });
  }
  if (entries.length !== expected.size)
    throw new Error(
      "Incomplete feed. Expected " + expected.size + " OAuth toolkits.",
    );
  entries.sort((a, b) => a.slug.localeCompare(b.slug, "en"));
  return {
    source,
    directoryUrl,
    checkedAt,
    faqRevision,
    counts: {
      total: entries.length,
      managed: entries.filter((e) => e.mode === "managed").length,
      custom: entries.filter((e) => e.mode === "custom").length,
    },
    entries,
  };
}

async function get(url, headers = { "User-Agent": userAgent }) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(90000),
      });
    } catch (error) {
      if (attempt === 3)
        throw new Error(
          "Could not read " +
            url +
            " (" +
            (error.cause?.code || error.name) +
            ").",
        );
      await new Promise((done) => setTimeout(done, 800 * attempt));
      continue;
    }
    if (response.ok) return response;
    if (response.status < 500 && response.status !== 429)
      throw new Error("HTTP " + response.status + " reading " + url);
    if (attempt === 3) throw new Error("Source unavailable: " + url);
    await response.body?.cancel();
    await new Promise((done) => setTimeout(done, 400 * attempt));
  }
}
async function getFaqs(slugs) {
  const ref = await (
    await get(faqRepo + "/git/ref/heads/next", githubHeaders)
  ).json();
  const revision = ref.object?.sha;
  if (!/^[0-9a-f]{40}$/.test(revision))
    throw new Error("Could not identify Composio documentation revision.");
  const body = await (
    await get(
      faqRepo + "/contents/docs/content/toolkits/faq?ref=" + revision,
      githubHeaders,
    )
  ).json();
  if (!Array.isArray(body) || body.length === 0)
    throw new Error("Missing toolkit FAQ index.");
  const files = body.filter(
    (f) =>
      f.type === "file" &&
      f.name.endsWith(".md") &&
      slugs.has(f.name.slice(0, -3)),
  );
  const result = new Map();
  let pos = 0;
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (pos < files.length) {
        const file = files[pos++];
        const text = await (
          await get(
            "https://raw.githubusercontent.com/ComposioHQ/composio/" +
              revision +
              "/docs/content/toolkits/faq/" +
              file.name,
          )
        ).text();
        result.set(file.name.slice(0, -3), text);
      }
    }),
  );
  return { result, revision };
}

async function refresh() {
  const [toolkits, markdown] = await Promise.all([
    get(source).then((r) => r.json()),
    get(directoryUrl + ".md").then((r) => r.text()),
  ]);
  const { result, revision } = await getFaqs(
    new Set(directoryRows(markdown).keys()),
  );
  const snapshot = buildDirectory(
    toolkits,
    markdown,
    result,
    new Date().toISOString().slice(0, 10),
    revision,
  );
  const { entries, ...metadata } = snapshot;
  const json =
    JSON.stringify(metadata, null, 2).slice(0, -2) +
    ',\n  "entries": [\n' +
    entries.map((e) => "    " + JSON.stringify(e)).join(",\n") +
    "\n  ]\n}\n";
  const temp = destination + "." + process.pid + ".tmp";
  try {
    await writeFile(temp, json, { flag: "wx" });
    if (
      JSON.parse(await readFile(temp, "utf8")).entries.length !== entries.length
    )
      throw new Error("Snapshot validation failed.");
    await rename(temp, destination);
  } finally {
    await rm(temp, { force: true });
  }
  console.log(
    "Saved " +
      entries.length +
      " OAuth toolkits (" +
      snapshot.counts.managed +
      " managed, " +
      snapshot.counts.custom +
      " bring-your-own), " +
      entries.filter((e) => e.providerUrl).length +
      " source-linked vendor starting points.",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  refresh().catch((error) => {
    console.error(
      "Directory refresh failed. Existing snapshot preserved. " + error.message,
    );
    process.exitCode = 1;
  });
}

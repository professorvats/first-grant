import { load } from "cheerio/slim";
import { agentCheckFor, type AgentCheckResult } from "./board-agent";
import { getDirectoryEntry } from "./directory-search";
import { visitRegistrationPortal } from "./research/registration-check";
import { parseDoc } from "./research/document";
import { download, publicUrl, siteOf } from "@/lib/research/network";
import { parseToolkitPage } from "./research/toolkit-documents";
import type { Guide, Source } from "./types";

type Reader = typeof download;
type Observation = Omit<AgentCheckResult, "checkedAt">;
const discovery = "https://www.googleapis.com/discovery/v1/apis/drive/v3/rest";
const notion = "https://app.notion.com/developers/connections";
const authConfigs = "https://dashboard.composio.dev/~/project/auth-configs";

function blocked(message: string, url?: string): Observation {
  return { status: "blocked", message, ...(url ? { url } : {}) };
}

async function checkDrive(
  guide: Guide,
  signal: AbortSignal,
  read: Reader,
): Promise<Observation> {
  const scope =
    guide.scenarioId === "picked-files"
      ? "drive.file"
      : guide.scenarioId === "whole-drive"
        ? "drive.readonly"
        : undefined;
  if (!scope)
    return blocked(
      "This guide has no recognized Drive scope to check.",
      discovery,
    );
  try {
    const response = await read(
      discovery,
      signal,
      (u) => u.href === discovery,
      900_000,
      "application/json",
    );
    const doc = JSON.parse(response.body);
    const method = doc?.resources?.files?.methods?.get;
    if (
      doc.name === "drive" &&
      doc.version === "v3" &&
      method?.id === "drive.files.get" &&
      method.httpMethod === "GET" &&
      Array.isArray(method.scopes) &&
      method.scopes.includes("https://www.googleapis.com/auth/" + scope)
    ) {
      return {
        status: "verified",
        url: discovery,
        message:
          "Google’s Drive v3 discovery document lists " +
          scope +
          " for files.get. Reading a file still requires an authorized test account.",
      };
    }
  } catch {
    /* Report the evidence we could not establish, including timeouts. */
  }
  return blocked(
    "The live Drive discovery document could not confirm " +
      scope +
      " for files.get. Check Google’s listed scopes before continuing.",
    discovery,
  );
}

const loginPath = /\/(?:login|log-in|signin|sign-in|sign_in)(?:\/|$)/i;
const settingsPath =
  /\/(?:settings\/api|(?:settings|developer|developers|console|dashboard|portal)(?:\/[a-z0-9_-]+){0,2}\/(?:oauth[-_/]?)?(?:apps|applications|clients)(?:\/(?:new|create|register))?|(?:oauth[-_/]?)?(?:apps|applications|clients)\/(?:new|create|register))\/?$/i;

function normalize(text: string) {
  return text
    .normalize("NFKC")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function providerSite(domain: string) {
  const u = publicUrl(domain.includes("://") ? domain : "https://" + domain);
  return u && siteOf(u);
}

async function registrationPassage(
  source: Source,
  site: string | undefined,
  signal: AbortSignal,
  read: Reader,
) {
  const entry = publicUrl(source.url);
  if (!entry || siteOf(entry) !== site) return;
  const quote = normalize(source.excerpt.replace(/(?:…|\.\.\.)\s*$/, ""));
  if (quote.length < 22 || quote.split(" ").length < 4) return;
  // Keep both the text and the section. A deprecated copy of the instructions can remain elsewhere.
  const page = await read(
    entry.href,
    signal,
    (u) => siteOf(u) === site && !loginPath.test(u.pathname),
    2_500_000,
  );
  const doc = parseDoc(page.url, page.body, page.mime);
  const block = doc.blocks.find(
    (b) =>
      normalize(b.heading) === normalize(source.section) &&
      normalize(b.text).includes(quote),
  );
  if (!block) return;
  let portal: URL | undefined;
  if (page.mime.includes("html")) {
    const $ = load(page.body);
    $("nav,aside,footer,header,pre,script,style").remove();
    // Only use a link attached to the precise instruction, not another settings or credentials link in the page navigation.
    const paragraph = $("p,li,dd,tr")
      .toArray()
      .find((el) => normalize($(el).text()) === normalize(block.text));
    for (const el of $(paragraph).find("a[href]").toArray()) {
      const href = $(el).attr("href") || "";
      if (!URL.canParse(href, page.url)) continue;
      const url = publicUrl(new URL(href, page.url).href);
      if (
        url &&
        siteOf(url) === site &&
        !url.search &&
        settingsPath.test(url.pathname)
      ) {
        portal = url;
        break;
      }
    }
  }
  return { portal };
}

function sameMethods(left: string[], right: string[]) {
  const sorted = (items: string[]) => [...new Set(items)].sort().join("|");
  return sorted(left) === sorted(right);
}

// Mixed OAuth toolkits can have a different registration owner for each method.
// The current HTML embeds the toolkit's typed metadata in a Next.js Flight row.
function methodOwnership(
  html: string,
  slug: string,
): { methods: string[]; managed: string[] } | undefined {
  const $ = load(html);
  for (const script of $("script").toArray()) {
    const text = $(script).text().trim();
    if (!text.includes("composioManagedAuthSchemes")) continue;
    const payload = /^self\.__next_f\.push\((\[.*\])\);?$/s.exec(text);
    if (!payload) continue;
    try {
      const row = JSON.parse(payload[1])?.[1];
      if (typeof row !== "string") continue;
      for (const line of row.split("\n")) {
        if (
          !/^[a-f0-9]+:\[/.test(line) ||
          !line.includes('"composioManagedAuthSchemes"')
        )
          continue;
        const data = JSON.parse(line.slice(line.indexOf(":") + 1))?.[3]
          ?.toolkit;
        if (data?.slug !== slug) continue;
        const strings = (v: unknown): v is string[] =>
          Array.isArray(v) && v.every((x) => typeof x === "string");
        if (
          strings(data.authSchemes) &&
          strings(data.composioManagedAuthSchemes)
        ) {
          return {
            methods: data.authSchemes,
            managed: data.composioManagedAuthSchemes,
          };
        }
      }
    } catch {
      /* A changed or partial Flight record cannot establish ownership. */
    }
  }
}

async function checkToolkit(
  guide: Guide,
  signal: AbortSignal,
  read: Reader,
): Promise<Observation> {
  const entry = guide.toolkitSlug && getDirectoryEntry(guide.toolkitSlug);
  if (!entry)
    return blocked(
      "The saved guide’s toolkit is missing from the directory. Research it again to confirm its identity.",
    );
  const canonical = entry.toolkitUrl;
  const markdown = canonical + ".md";
  const mismatch = () =>
    blocked(
      "The live toolkit could not confirm the directory’s OAuth methods and registration ownership. Compare its current authentication settings before configuring a connection.",
      canonical,
    );
  let managed: string[];
  let methods: string[];
  try {
    const page = await read(
      markdown,
      signal,
      (u) => u.href === markdown,
      2_500_000,
      "text/markdown",
    );
    const toolkit = parseToolkitPage(entry.slug, canonical, page.body);
    if (!toolkit) return mismatch();
    methods = toolkit.methods.filter((m) => m.includes("OAUTH"));
    if (
      !methods.length ||
      !sameMethods(methods, entry.oauthMethods) ||
      toolkit.managed !== entry.managedMethods.length > 0
    )
      return mismatch();
    if (toolkit.managed && methods.length > 1) {
      const html = await read(
        canonical,
        signal,
        (u) => u.href === canonical,
        2_500_000,
        "text/html",
      );
      const live = methodOwnership(html.body, entry.slug);
      if (
        !live ||
        !sameMethods(
          live.methods.filter((m) => m.includes("OAUTH")),
          methods,
        )
      )
        return mismatch();
      managed = live.managed.filter((m) => m.includes("OAUTH"));
    } else {
      managed = toolkit.managed ? methods : [];
    }
    if (!sameMethods(managed, entry.managedMethods)) return mismatch();
  } catch {
    return mismatch();
  }
  const custom = methods.filter((m) => !managed.includes(m));
  const names: Record<string, string> = {
    OAUTH2: "OAuth 2.0",
    OAUTH1: "OAuth 1.0",
    DCR_OAUTH: "dynamic client registration",
    S2S_OAUTH2: "server-to-server OAuth 2.0",
  };
  const label = (m: string) =>
    methods.length > 1 && names[m]
      ? names[m] + " (" + m + ")"
      : (names[m] ?? m);
  const statements = [
    managed.length &&
      "Composio supplies the OAuth app for " +
        managed.map(label).join(", ") +
        ".",
    custom.length &&
      "You supply the OAuth app for " + custom.map(label).join(", ") + ".",
  ].filter(Boolean);
  const result: Observation = {
    status: "verified",
    url: canonical,
    message:
      entry.name +
      "’s live toolkit confirms the registration owner. " +
      statements.join(" "),
  };
  if (managed.length && !guide.scenarioId.startsWith("own-"))
    return {
      ...result,
      handoffUrl: authConfigs,
      handoffLabel: "Open Composio auth configs",
      handoffStepId: "auth-config",
    };
  const source = guide.sources.find((s) => s.id === "provider-registration");
  if (!source) return result;
  const site = entry.providerUrl
    ? providerSite(entry.providerUrl)
    : providerSite(guide.domain);
  if (!site || site === "composio.dev") return result;
  try {
    const passage = await registrationPassage(source, site, signal, read);
    if (passage?.portal) {
      const portal = await visitRegistrationPortal(
        passage.portal,
        signal,
        read,
      );
      return {
        ...result,
        message: result.message + " " + portal.text,
        handoffUrl: passage.portal.href,
        handoffLabel: "Open " + entry.name + " app settings",
        handoffStepId: "register",
      };
    }
    if (passage)
      return {
        ...result,
        message:
          result.message +
          " The registration instructions still match. They yielded no confirmed app settings link.",
        handoffUrl: source.url,
        handoffLabel: "Open registration instructions",
        handoffStepId: "register",
      };
  } catch {
    /* Toolkit metadata remains verified even when the vendor instructions cannot be read. */
  }
  return {
    ...result,
    message:
      result.message +
      " The provider’s registration instructions could not be reconfirmed.",
  };
}

async function observe(
  guide: Guide,
  signal: AbortSignal,
  read: Reader,
): Promise<Observation> {
  const check = agentCheckFor(guide);
  let observation: Observation;
  if (check?.kind === "drive")
    observation = await checkDrive(guide, signal, read);
  else if (check?.kind === "toolkit")
    observation = await checkToolkit(guide, signal, read);
  else if (check?.kind === "notion") {
    const portal = await visitRegistrationPortal(new URL(notion), signal, read);
    observation = {
      status: portal.seen ? "verified" : "blocked",
      url: notion,
      message: portal.text,
      handoffUrl: notion,
      handoffLabel: "Open Notion developer portal",
      handoffStepId: "portal",
    };
  } else if (check?.kind === "registration") {
    const source = guide.sources.find(
      (s) => s.id === check.step.evidence.sourceIds[0],
    )!;
    let site = providerSite(guide.domain);
    const url = publicUrl(source.url);
    const origin = guide.researchEntry && publicUrl(guide.researchEntry);
    if (url && site && siteOf(url) !== site && origin && siteOf(origin) === site) {
      try {
        const entry = await read(origin.href, signal, u => siteOf(u) === site);
        if (parseDoc(entry.url, entry.body, entry.mime).links.some(l => l.currentManual && l.url === url.href))
          site = siteOf(url);
      } catch { /* The provider must still designate the external manual. */ }
    }
    if (!url || !site || siteOf(url) !== site)
      observation = blocked(
        "The registration citation could not be tied to this provider’s website.",
      );
    else {
      observation = blocked(
        "The cited section could not confirm the saved registration passage. Check the current provider instructions before creating your app.",
        source.url,
      );
      try {
        const passage = await registrationPassage(source, site, signal, read);
        if (passage) {
          const portal = passage.portal && await visitRegistrationPortal(passage.portal, signal, read);
          observation = {
            status: "verified",
            url: source.url,
            message:
              "Matched the guide’s registration instructions in “" +
              source.section +
              "” on " +
              url.hostname +
              "." + (portal ? " " + portal.text : ""),
            handoffUrl: passage.portal?.href ?? source.url,
            handoffLabel: passage.portal ? "Open app settings" : "Open registration instructions",
            handoffStepId: "registration",
          };
        }
      } catch {
        /* Leave the check blocked when the source could not be verified. */
      }
    }
  } else
    observation = blocked(
      "There is no supported public setup check for this guide.",
    );
  return observation;
}

export async function runBoardAgentCheck(
  guide: Guide,
  requestSignal: AbortSignal,
  read: Reader = download,
): Promise<AgentCheckResult> {
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(20_000)]);
  const timeout = blocked(
    "The live check was interrupted before it finished. Run it again to verify the current source.",
  );
  let interrupt: (() => void) | undefined;
  try {
    const interrupted = new Promise<Observation>((resolve) => {
      interrupt = () => resolve(timeout);
      signal.addEventListener("abort", interrupt, { once: true });
    });
    // Some platform DNS lookups finish asynchronously even after cancellation.
    const result = signal.aborted
      ? timeout
      : await Promise.race([observe(guide, signal, read), interrupted]);
    return { ...result, checkedAt: new Date().toISOString() };
  } finally {
    if (interrupt) signal.removeEventListener("abort", interrupt);
  }
}

import { load } from "cheerio/slim";
import type { Guide, Source, Step } from "../types";
import type { Doc } from "./document";
import { download, publicUrl, siteOf } from "./network";

const loginPath = /\/(?:login|log-in|signin|sign-in|sign_in)(?:\/|$)/i;
const appSettingsPath =
  /\/(?:settings|developer|developers|console|dashboard|portal)(?:\/[^/]+){0,3}\/(?:oauth[-_/]?)?(?:apps|applications|clients)(?:\/(?:new|create|register))?\/?$/i;

function registrationLink(guide: Guide, pages: Doc[], site: string) {
  const registration = guide.steps.find((step) => step.id === "registration");
  const source = guide.sources.find((s) =>
    registration?.evidence.sourceIds.includes(s.id),
  );
  if (!source) return;
  const documentUrl = new URL(source.url);
  documentUrl.hash = "";
  const page = pages.find((p) => p.url === documentUrl.href);
  for (const link of page?.links ?? []) {
    const url = publicUrl(link.url);
    if (
      url &&
      siteOf(url) === site &&
      !url.search &&
      appSettingsPath.test(url.pathname)
    ) {
      return { url, source };
    }
  }
}

function registrationView(html: string) {
  const $ = load(html);
  if (
    $('form input[type="password"]').length &&
    /\b(?:sign in|log in|login)\b/i.test($("title,h1,form button").text())
  ) {
    return "The app settings page presented a sign-in form.";
  }
  if (
    $('form input[name="client_name"], form input[name="application[name]"]')
      .length
  ) {
    return "The app settings page presented a registration form.";
  }
}

// Probe one documented settings URL anonymously. A sign-in redirect is the whole observation.
export async function checkRegistrationEntry(
  guide: Guide,
  pages: Doc[],
  site: string,
  signal: AbortSignal,
  progress: (message: string) => void,
  read = download,
): Promise<Guide> {
  const entry = registrationLink(guide, pages, site);
  if (!entry || signal.aborted) return guide;
  progress(
    "Opening the documented app settings anonymously to check the handoff.",
  );
  let observation: string | undefined;
  const allow = (url: URL) => {
    if (siteOf(url) !== site) return false;
    if (loginPath.test(url.pathname)) {
      observation =
        "The official app settings redirected an anonymous request to sign-in.";
      return false;
    }
    return (
      url.origin === entry.url.origin &&
      url.pathname.replace(/\/$/, "") ===
        entry.url.pathname.replace(/\/$/, "") &&
      !url.search
    );
  };
  try {
    const page = await read(entry.url.href, signal, allow, 650_000);
    if (page?.mime.includes("html") && page.body)
      observation = registrationView(page.body);
  } catch {
    // A redirect to sign-in deliberately ends the request before any account interaction.
  }
  if (!observation)
    return {
      ...guide,
      status: "partial",
      unknowns: [
        ...guide.unknowns,
        "An anonymous check could not verify the registration screen. Open the app settings from the cited instructions with your provider account.",
      ],
    };
  const proof: Source = {
    id: "registration-check",
    title: guide.provider + " · App settings",
    url: entry.url.href,
    section: "Anonymous registration check",
    excerpt: observation,
    checkedAt: guide.checkedAt,
  };
  const step: Step = {
    id: "locate-registration",
    title: "Check the registration entry point",
    phase: "First test",
    owner: "Agent",
    verifiedByResearch: true,
    action:
      observation + " Open the app settings to continue with your own account.",
    doneWhen:
      "An anonymous request to the documented settings reached a sign-in or registration screen.",
    blocker:
      "If you cannot reach the settings while signed in, ask your workspace owner which role can manage OAuth apps.",
    evidence: {
      kind: "tested",
      text: observation,
      sourceIds: [proof.id, entry.source.id],
    },
  };
  return {
    ...guide,
    steps: [...guide.steps, step],
    sources: [...guide.sources, proof],
  };
}

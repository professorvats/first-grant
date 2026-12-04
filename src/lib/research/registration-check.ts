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

export async function visitRegistrationPortal(
  entry: URL,
  signal: AbortSignal,
  read = download,
) {
  let redirectedToLogin = false;
  const allow = (url: URL) => {
    if (siteOf(url) !== siteOf(entry)) return false;
    if (loginPath.test(url.pathname) && url.href !== entry.href) {
      redirectedToLogin = true;
      return false; // Stop at the Location header before fetching the login page.
    }
    return (
      url.origin === entry.origin &&
      !url.search &&
      url.pathname.replace(/\/$/, "") === entry.pathname.replace(/\/$/, "")
    );
  };
  try {
    const page = await read(entry.href, signal, allow, 900_000, "text/html");
    if (page.mime.includes("html")) {
      const $ = load(page.body);
      const signIn = /\b(?:sign in|log in|login)\b/i;
      const form = $("form")
        .toArray()
        .some(
          (element) =>
            $(element).find('input[type="password"],input[type="email"]')
              .length > 0 &&
            (signIn.test($(element).text()) ||
              signIn.test($("title,h1").text())),
        );
      if (form)
        return {
          seen: true,
          text: "The anonymous request reached a sign-in form.",
        };
      if (
        $('form input[name="client_name"],form input[name="application[name]"]')
          .length
      )
        return {
          seen: true,
          text: "The anonymous request reached an application registration form.",
        };
      const script = $("script[src],script[type=module]").length > 0;
      $("script,style,noscript,template,svg").remove();
      if (script && $("body").text().trim().length < 250)
        return {
          seen: false,
          text: "The portal returned a JavaScript shell. Open it in your browser to see the sign-in or registration screen.",
        };
    }
    return {
      seen: false,
      text: "The portal opened, but the public response did not identify a sign-in or registration form.",
    };
  } catch {
    return redirectedToLogin
      ? {
          seen: true,
          text: "The provider redirected the anonymous request to sign-in.",
        }
      : {
          seen: false,
          text: "The anonymous request could not confirm the portal’s registration screen. Open it in your browser.",
        };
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
  const portal = await visitRegistrationPortal(entry.url, signal, read);
  if (!portal.seen)
    return {
      ...guide,
      status: "partial",
      unknowns: [
        ...guide.unknowns,
        "An anonymous check could not verify the registration screen. Open the app settings from the cited instructions with your provider account.",
      ],
    };
  const observation = portal.text;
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

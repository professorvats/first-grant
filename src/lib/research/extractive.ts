import type { Finding, Guide, Step } from "../types";
import type { Identity } from "./discovery";
import { userLimitBeforeApproval, type Fact } from "./evidence";

function domainSlug(domain: string): string {
  // Keep slugs readable and distinguish domains whose punctuation normalizes identically.
  let hash = BigInt("14695981039346656037");
  for (const ch of domain) {
    hash = BigInt.asUintN(64,(hash ^ BigInt(ch.charCodeAt(0))) * BigInt("1099511628211"));
  }
  return domain.replace(/[^a-z0-9]/g, "-").slice(0,88) + "-" + hash.toString(36);
}

function unknown(text: string): Finding {
  return { text, kind: "unknown", sourceIds: [] };
}
function reference(f: Fact): Finding {
  return { text: f.excerpt, kind: "documented", sourceIds: [f.id] };
}
type Content = Pick<
  Step,
  "title" | "phase" | "owner" | "action" | "doneWhen" | "blocker"
>;

export function deriveGuide(
  identity: Identity,
  scenario: string,
  facts: Fact[],
  checkedAt: string,
): Guide {
  const byKind = new Map(facts.map((f) => [f.kind, f]));
  const confirmed =
    !byKind.has("unsupported") &&
    byKind.has("authorization") &&
    (byKind.has("consent") ||
      byKind.has("registration") ||
      byKind.has("redirect"));
  const name = identity.name;
  const unknowns: string[] = [];
  const steps: Step[] = [];
  const add = (kind: string, content: Content) => {
    const fact = byKind.get(kind);
    if (fact && confirmed)
      steps.push({ ...content, id: kind, evidence: reference(fact) });
  };
  add("registration", {
    title: "Register your application",
    phase: "First test",
    owner: "Developer",
    action:
      "Open the cited registration instructions and create the application under the account that will own it.",
    doneWhen:
      "You can reopen the new application in the provider's developer settings.",
    blocker:
      "If creation is unavailable, confirm your account role with the workspace owner before continuing.",
  });
  add("redirect", {
    title: "Configure the callback URL",
    phase: "First test",
    owner: "Developer",
    action:
      "Review the provider's callback requirements and enter the redirect URL used by your web app.",
    doneWhen:
      "Your callback URL is saved and matches the URL sent in your authorization request.",
    blocker:
      "Compare the scheme, domain, port and full path of the registered callback with the one your app sends.",
  });
  add("api-key", {
    title: "Create the API key required for OAuth requests",
    phase: "First test", owner: "Developer",
    action: byKind.get("api-key")?.excerpt ?? "",
    doneWhen: "Your test client has both the application API key and the OAuth configuration.",
    blocker: "Ask the app owner to generate the required key in the registered application.",
  });
  add("permissions", {
    title: "Choose permissions for the feature",
    phase: "First test",
    owner: "Developer",
    action:
      "Map each operation your agent performs to a scope in the cited documentation and request only the necessary permissions.",
    doneWhen: "You have a list of requested scopes with a reason for each.",
    blocker:
      "If the scope is unclear, open the API operation for the exact action and check its permission requirements.",
  });
  add("pkce", {
    title: "Configure PKCE for the code flow",
    phase: "First test",
    owner: "Developer",
    action:
      "Use the provider’s documented PKCE flow for this integration. Enable PKCE in your OAuth client and keep the verifier for the matching authorization request.",
    doneWhen: "Your authorization request uses a PKCE challenge and your callback can retrieve its matching verifier.",
    blocker: "Check the provider’s supported challenge method and your OAuth library’s PKCE settings.",
  });
  add("consent", {
    title: "Run a test authorization",
    phase: "First test",
    owner: "Developer",
    action:
      "Follow the documented authorization flow with a test account you control. Verify the provider sends the response back to your app.",
    doneWhen:
      "Your test account completes consent and the return to your app succeeds.",
    blocker:
      "Record the provider's error code and recheck the callback and account eligibility.",
  });
  add("exchange", {
    title: "Exchange the authorization code",
    phase: "First test",
    owner: "Developer",
    action:
      "After your test user approves access, follow the documented code exchange to obtain an access token.",
    doneWhen: "The provider accepts the test authorization code and returns a token to your application.",
    blocker: "Check the token endpoint, callback URL and the provider’s required exchange parameters. Keep codes and tokens out of logs.",
  });
  add("test", {
    title: "Verify the first API call",
    phase: "First test",
    owner: "Developer",
    action:
      "Follow the cited instructions for using the access token. Test a read operation allowed by your requested scopes.",
    doneWhen: "A permitted API call returns the expected test account data.",
    blocker:
      "Check the granted scopes and the account used for the test. Keep token values out of logs.",
  });
  const release = byKind.get("review");
  const userCap = release?.excerpt.split(/(?<=[.!?])\s+/).find(s => userLimitBeforeApproval.test(s));
  add("review", {
    title: userCap ? "Get approval before exceeding the user limit" : "Check the distribution requirements",
    phase: "Customer launch",
    owner: "Developer",
    action: userCap ? userCap + " Keep the pilot within that limit while the app owner requests approval to expand." :
      "Compare your intended customer distribution with the conditions in the cited review guidance. Record which conditions apply.",
    doneWhen:
      "You know whether your release requires a submission and who must submit it.",
    blocker:
      "If the instructions cover a directory listing, ask the provider whether direct distribution follows a separate path.",
  });
  for (const step of steps) {
    const fact = byKind.get(step.id);
    if (fact && ["consent", "exchange", "test", "pkce", "permissions", "redirect"].includes(step.id)) {
      step.action = fact.excerpt.replace(/[:.]?$/, ".") + " " + step.action;
    }
  }
  const missing = ["registration", "consent", "exchange", "test"].filter(id => !byKind.has(id));
  const gaps: Record<string, string> = {
    registration: "App owner: which provider portal or registration endpoint issues the client ID for this web app?",
    consent: "Developer: which authorization flow should the test user open, and which callback receives the grant?",
    exchange: "Developer: how does this client exchange the grant for a user access token?",
    test: "Developer: which read-only API call and scope verify the consenting user's identity or data?",
  };
  if (confirmed) unknowns.push(...missing.map(id => gaps[id]));
  if (byKind.has("unsupported"))
    unknowns.push(
      "The provider explicitly describes an OAuth limitation. Confirm the supported authentication method before investing in registration.",
    );
  else if (!confirmed)
    unknowns.push(
      "The retrieved pages did not establish that third-party apps can request delegated access to this provider's API. Supply its official OAuth developer-docs URL to continue.",
    );
  if (confirmed && !byKind.has("registration"))
    unknowns.push(
      "The registration entry and required account role still need confirmation from the provider.",
    );
  if (!byKind.has("review"))
    unknowns.push(
      "Customer-launch approval requirements were not found in the reviewed pages. Check public distribution rules before committing to a launch date.",
    );
  const reviewFact = byKind.get("review");
  if (
    confirmed &&
    reviewFact &&
    !userCap &&
    !(
      /public(?:ly)?|external|direct distribution|other (?:organizations|workspaces|users)/i.test(
        reviewFact.excerpt,
      ) &&
      /must|required|without|approval|before|only need/i.test(
        reviewFact.excerpt,
      )
    )
  ) {
    unknowns.push(
      "The review instructions cover a particular submission or testing case. Ask the provider whether direct customer installs require review for your intended distribution.",
    );
  }
  const timeline = byKind.get("wait");
  if (!timeline)
    unknowns.push(
      "The reviewed sources did not publish an applicable review estimate. Ask developer support about the review queue for your exact distribution path.",
    );
  const registration = byKind.get("registration");
  if (steps[0]?.id === "registration" && registration) {
    const registerEndpoint = registration.excerpt.match(/\bPOST\s+(\/[\w./-]+)/i);
    if (registerEndpoint) {
      steps[0].action = "Register the web client using POST " + registerEndpoint[1] + " on your target provider server. Follow the cited method for required fields and use your application's callback URL.";
      steps[0].doneWhen = "The target server returns a client ID for the application and its callback.";
    }
    const useful = registration.excerpt
      .split(/(?<=[.!?])\s+(?=[A-Z])/)
      .find((s) =>
        /visit|navigate|click|select|open|use the|register an application on|developer (?:console|portal)|dashboard|(?:user|account|developer|application) settings/i.test(
          s,
        ),
      );
    if (!registerEndpoint && useful && useful.length <= 280)
      steps[0].action =
        useful
          .replace(/^To do so, (?:first )?/i, "")
          .replace(/^./, (c) => c.toUpperCase())
          .replace(/(?:,? as shown (?:below|here))?:?$/, "")
          .replace(/[.:]$/, "") + ".";
  }
  const nextAction =
    (confirmed && missing.includes("registration") ? gaps.registration : steps[0]?.action) ??
    "Find the provider's official instructions for registering a third-party OAuth client and research that documentation URL.";
  const slug = identity.slug ?? domainSlug(identity.site);
  const sources = new Map(facts.map(({ kind, ...source }) => [source.id, source]));
  const basic = {
    versionId: crypto.randomUUID(),
    provider: name,
    slug,
    domain: identity.displayDomain ?? identity.site,
    scenario: scenario || "External users · Web app",
    scenarioId: "external-web",
    checkedAt,
    origin: "research" as const,
    researchMethod: "extractive" as const,
    researchEntry: identity.entry.href,
    sources: [...sources.values()],
    steps,
    status: (!confirmed || unknowns.length
      ? "partial"
      : "ready") as Guide["status"],
    unknowns,
    nextAction,
  };
  return {
    ...basic,
    summary: confirmed
      ? "Plan a first test using " +
        name +
        "’s published OAuth instructions, then confirm the requirements for your public release."
      : "We found limited evidence for " +
        name +
        ". Confirm its developer OAuth offering before planning an integration.",
    difficulty: confirmed
      ? {
          text: byKind.has("review")
            ? "Registration plus a distribution check"
            : "Developer setup required",
          kind: "estimate",
          sourceIds: [
            (byKind.get("registration") ?? byKind.get("authorization"))!.id,
          ],
        }
      : unknown("Provider OAuth support needs confirmation"),
    effort: confirmed && !missing.length
      ? {
          text: "Allow 30–90 minutes of developer time for registration, consent and one API read, assuming developer access, a working callback and an eligible test account. Approval waits are separate.",
          kind: "estimate",
          sourceIds: [],
        }
      : unknown(confirmed ? "First-test effort depends on an unresolved step. " + gaps[missing[0]] : "Insufficient setup evidence to estimate effort"),
    wait:
      timeline && confirmed
        ? {
            ...reference(timeline),
            text:
              "For the submission described in “" +
              timeline.title +
              "” · " +
              timeline.excerpt.split(/(?<=[.!?])\s/)[0],
          }
        : unknown(
            "Review timing unconfirmed. Ask the provider about your distribution route.",
          ),
  };
}

import type { DirectoryResearchTarget } from "../directory-types";
import type { Finding, Guide, Source, Step } from "../types";
import type { Fact } from "./evidence";
import { applyFirstRead, resolveFirstRead, type FirstRead } from "./operation-permission";
import { ProviderIdentityError } from "./discovery";
import {
  documentUrls,
  providerPassages,
  readToolkitDocuments,
  source,
  type ToolkitDocuments,
} from "./toolkit-documents";
import {
  checkedAt as snapshotDate,
  source as snapshotFeed,
} from "../../data/composio-directory.json";

const labels: Record<string, string> = {
  OAUTH1: "OAuth 1",
  OAUTH2: "OAuth 2",
  DCR_OAUTH: "dynamic client registration",
  S2S_OAUTH2: "server-to-server OAuth 2",
};
const documented = (s: Source): Finding => ({
  kind: "documented",
  text: s.excerpt,
  sourceIds: [s.id],
});
const unknown = (text: string): Finding => ({
  kind: "unknown",
  text,
  sourceIds: [],
});
const estimate = (text: string): Finding => ({
  kind: "estimate",
  text,
  sourceIds: [],
});

export function composeDirectoryGuide(
  target: DirectoryResearchTarget,
  docs: ToolkitDocuments,
  site: string | undefined,
  facts: Fact[],
  requestedScenario: string,
  checkedAt: string,
  launchRoute: "external-web" | "own-pilot" | "own-commercial" = "external-web",
  read?: FirstRead,
): Guide {
  const methods = target.oauthMethods;
  const path =
    ["OAUTH2", "OAUTH1", "DCR_OAUTH", "S2S_OAUTH2"].find((m) =>
      target.managedMethods.includes(m),
    ) ??
    ["OAUTH2", "OAUTH1", "DCR_OAUTH", "S2S_OAUTH2"].find((m) =>
      methods.includes(m),
    );
  const managed = launchRoute === "external-web" && !!path && target.managedMethods.includes(path);
  const mismatch =
    !!docs.page &&
    (docs.page.managed !== (target.mode === "managed") ||
      !methods.every((m) => docs.page!.methods.includes(m)));
  const delegated = path === "OAUTH1" || path === "OAUTH2";
  const perUser = delegated && !mismatch;
  const mode = managed ? "Composio-managed" : "custom";
  const name = target.name;
  const sources: Source[] = [];
  function addSource(
    id: string,
    title: string,
    url: string,
    section: string,
    excerpt: string,
  ) {
    const item = source(id, title, url, section, excerpt, checkedAt);
    sources.push(item);
    return item;
  }
  const directory = source(
    "directory",
    "Composio directory data · " + name,
    snapshotFeed,
    "Snapshot fields · " + target.slug,
    "authSchemes (OAuth entries): " +
      methods.join(", ") +
      ". composioManagedAuthSchemes (OAuth entries): " +
      (target.managedMethods.join(", ") || "[]") +
      ".",
    snapshotDate,
  );
  sources.push(directory);
  const toolkit =
    docs.page &&
    addSource(
      "toolkit",
      "Composio toolkit · " + name,
      docs.canonical,
      "Live toolkit · Authentication",
      "Auth: " +
        docs.page.methods.join(", ") +
        ". Composio-managed OAuth available? " +
        (docs.page.managed ? "Yes" : "No") +
        ".",
    );
  const modelSource =
    perUser &&
    docs.directoryLine &&
    addSource(
      "ownership",
      "Composio · Managed OAuth apps",
      documentUrls.managedDirectory,
      "Registration ownership",
      docs.directoryLine,
    );
  const config =
    docs.configLine &&
    !managed &&
    delegated &&
    addSource(
      "custom-config",
      "Composio · Custom auth configurations",
      documentUrls.configManual,
      "Configure a custom OAuth app",
      docs.configLine,
    );
  const connection =
    docs.connectLine &&
    perUser &&
    addSource(
      "connect",
      "Composio · End-user connections",
      documentUrls.ownToolsManual,
      "Connect Link and connection ownership",
      docs.connectLine,
    );
  const operation = docs.page?.operation;
  const operationSource =
    operation &&
    addSource(
      "operation",
      "Composio toolkit · " + name,
      docs.canonical,
      "Tools · " + operation.title,
      operation.title + " — " + operation.slug,
    );
  const customSetup = docs.page?.setup;
  const setup =
    perUser &&
    customSetup &&
    addSource(
      "toolkit-setup",
      "Composio toolkit · " + name,
      docs.canonical,
      customSetup.heading,
      customSetup.text,
    );
  function providerSource(kind: string) {
    const fact = facts.find((f) => f.kind === kind);
    if (fact) {
      const clauses = fact.excerpt.split(/;\s*(?:however,\s*)?|(?<=[.!?])\s+/);
      const routeText = kind === "pilot" ? clauses.find(s => /pilot|early customers/i.test(s)) :
        kind === "commercial" ? clauses.find(s => /commercial/i.test(s)) : undefined;
      return addSource(
        "provider-" + kind,
        "Provider documentation · " + fact.title,
        fact.url,
        fact.section,
        kind === "pkce"
          ? (fact.excerpt
              .split(/(?<=[.!?])\s+/)
              .find(
                (sentence) =>
                  /PKCE|proof key for code exchange/i.test(sentence) &&
                  /requir|must|recommend|should|mandatory/i.test(sentence),
              ) ?? fact.excerpt)
          : routeText ?? fact.excerpt,
      );
    }
  }
  const providerRegistration =
    !managed && perUser ? providerSource("registration") : undefined;
  const pkce =
    !managed && path === "OAUTH2" && perUser
      ? providerSource("pkce")
      : undefined;
  const permission = providerSource("permissions");
  const providerAuth =
    perUser && !permission && !providerRegistration
      ? providerSource("authorization")
      : undefined;
  const admin = perUser ? providerSource("admin") : undefined;
  const reviewKind = launchRoute === "own-pilot" ? "pilot" : launchRoute === "own-commercial" ? "commercial" : "review";
  const review = !managed && perUser
    ? providerSource(reviewKind)
    : undefined;
  const waitFact = facts.find((f) => f.kind === "wait");
  const timedReview =
    review &&
    waitFact &&
    review.url === waitFact.url &&
    /oauth|external|production|public/i.test(
      waitFact.title + " " + waitFact.section + " " + waitFact.excerpt,
    ) &&
    !/marketplace|listing|store review|partner program/i.test(
      waitFact.title + " " + waitFact.section + " " + waitFact.excerpt,
    )
      ? providerSource("wait")
      : undefined;
  const hasProvider = sources.some((s) => s.id.startsWith("provider-"));
  const steps: Step[] = [];
  const first = (
    title: string,
    action: string,
    doneWhen: string,
    blocker: string,
  ) => {
    steps.push({
      id: "auth-config",
      phase: "First test",
      owner: "Developer",
      title,
      action,
      doneWhen,
      blocker,
      evidence: {
        kind: "documented",
        text:
          "Composio lists " +
          (labels[path ?? ""] ?? "these methods") +
          " for " +
          name +
          ".",
        sourceIds: [
          directory.id,
          ...(toolkit ? [toolkit.id] : []),
          ...(modelSource ? [modelSource.id] : []),
        ],
      },
    });
  };
  if (mismatch || !path) {
    first(
      "Reconcile the authentication methods",
      "Open the current " +
        name +
        " toolkit and compare its auth options with the selected directory entry. Confirm the exact method in the Composio dashboard.",
      "You have a current, supported method and know who supplies its credentials.",
      "Send Composio the toolkit slug and the conflicting method labels.",
    );
  } else if (managed) {
    first(
      "Choose the managed " + labels[path] + " configuration",
      "In your Composio project, choose " +
        name +
        " and use its managed " +
        labels[path] +
        " configuration. Select the permissions for one feature you want to test.",
      "Your project has a managed configuration for the intended toolkit and method.",
      "If your required scope is unavailable, investigate a custom OAuth app before requesting broader access.",
    );
  } else if (delegated) {
    first(
      "Start a custom " + name + " configuration",
      "Open Auth Configs in your Composio project, select " +
        name +
        " and choose custom " +
        labels[path] +
        ". Record the requested application fields and callback URL.",
      "You can identify the required credential fields and callback for this configuration.",
      "If you have no developer account or cannot create a client, identify the provider account owner who can register it.",
    );
    const detail = setup ?? providerRegistration ?? config;
    steps.push({
      id: "register",
      phase: "First test",
      owner: "Developer",
      title: "Register and configure your OAuth app",
      action:
        (setup
          ? customSetup!.text + " "
          : providerRegistration
            ? /visit|open|navigate|select/i.test(
                providerRegistration.excerpt,
              ) && !providerRegistration.excerpt.endsWith("…")
              ? providerRegistration.excerpt + " "
              : "Follow the linked provider instructions for app registration. "
            : "Find the provider's OAuth app registration settings. ") +
        "Register the app under its long-term owner. Match the callback shown in Composio and save the required client credentials in the auth configuration.",
      doneWhen:
        "The registration belongs to your team and the Composio configuration contains its required credentials.",
      blocker:
        "Compare the full callback path and the app type. Ask the provider which role or program grants access to registration.",
      evidence: detail
        ? {
            ...documented(detail),
            sourceIds: [
              ...new Set([
                detail.id,
                ...(providerRegistration ? [providerRegistration.id] : []),
                ...(config ? [config.id] : []),
              ]),
            ],
          }
        : unknown(
            "The directory identifies a custom method. Verify the registration portal and credential fields independently.",
          ),
    });
  } else if (path === "DCR_OAUTH") {
    first(
      "Check dynamic registration for this server",
      "Open the " +
        name +
        " toolkit’s DCR_OAUTH configuration and inspect the server URL and authorization metadata it requests. Confirm whether the server accepts new client registrations for your tenant.",
      "You have identified the supported registration flow and the tenant where it may run.",
      "If dynamic registration is disabled, ask the server operator whether an existing client or tenant allowlist is required.",
    );
  } else {
    first(
      "Confirm the service-account use case",
      "Open the " +
        name +
        " toolkit’s S2S_OAUTH2 configuration. Identify the application identity, tenant, requested credential fields and administrator who can authorize it.",
      "The intended feature can run under a service identity, or you have found a separate user-delegated flow.",
      "If each customer must connect their own account, ask the provider whether it offers a delegated OAuth client for this API.",
    );
  }
  if (pkce) {
    steps.push({
      id: "pkce",
      phase: "First test",
      owner: "Developer",
      title: "Check PKCE for the authorization flow",
      action:
        "Review the cited PKCE rule for your client type. Confirm the OAuth configuration supports it before testing consent.",
      doneWhen:
        "Your client can send the code challenge and use the matching verifier for the token exchange.",
      blocker:
        "If the configuration has no PKCE option, confirm support for this provider and client type before sending users through consent.",
      evidence: documented(pkce),
    });
  }
  if (perUser && (permission || providerAuth)) {
    const claim = (permission ?? providerAuth)!;
    steps.push({
      id: "permissions",
      phase: "First test",
      owner: "Developer",
      title: "Confirm permissions for your operation",
      action:
        "Compare the " +
        name +
        " operation you need with the provider’s published authorization guidance. Record the least-privileged permission that covers it.",
      doneWhen:
        "The operation, required permission and relevant provider reference are recorded together.",
      blocker:
        "If the documentation covers several account types, verify your account tier and tenant before choosing a permission.",
      evidence: documented(claim),
    });
  }
  if (perUser) {
    steps.push({
      id: "authorize",
      phase: "First test",
      owner: "Developer",
      title: "Connect one test account",
      action:
        "Start a connection for a test user in your app. Open the Connect Link, review the permissions shown by " +
        name +
        ", and authorize. Check the connected account’s owner and active status before using it.",
      doneWhen:
        "An active connection belongs to the same test user who initiated it.",
      blocker:
        "If consent is blocked, record the provider’s error, tenant, and requested permissions. Ask the workspace administrator about app restrictions.",
      evidence: connection
        ? documented(connection)
        : unknown(
            "Confirm the current Composio connection flow before testing.",
          ),
    });
  }
  if (!mismatch && path) {
    if (operation && operationSource) {
      steps.push({
        id: "select-test-operation",
        title: "Find a read operation for the first test",
        phase: "First test",
        owner: "Agent",
        verifiedByResearch: true,
        action:
          "The agent found “" +
          operation.title +
          "” (" +
          operation.slug +
          ") in the live " +
          name +
          " toolkit. Use it for the first call after connecting a test account.",
        doneWhen:
          "The guide records a candidate read operation, its tool ID and its documentation.",
        blocker:
          "If this operation needs data your test account cannot access, choose another documented read for a resource it owns.",
        evidence: documented(operationSource),
      });
    }
    steps.push({
      id: "first-call",
      phase: "First test",
      owner: "Developer",
      title: operation
        ? "Test “" + operation.title + "”"
        : "Make one permitted test call",
      action:
        (path === "DCR_OAUTH"
          ? "Complete the supported registration and authorization flow with a test tenant. "
          : path === "S2S_OAUTH2"
            ? "Have the administrator authorize the test service identity. "
            : "") +
        (operation
          ? "Inspect the inputs and scopes for " +
            operation.slug +
            ". Its minimum permission is unconfirmed. Check the provider’s endpoint documentation before running it against data you control."
          : "Select a read-only operation the provider documents and run it against a resource you control."),
      doneWhen:
        "The response identifies or returns the expected test resource using the intended identity.",
      blocker:
        "Check the account, tenant, required plan and granted scopes. If the tool needs a resource ID, use a fixture visible to the test identity.",
      evidence: operationSource
        ? documented(operationSource)
        : unknown(
            "A safe operation must be selected and executed by the developer.",
          ),
    });
  }
  if (managed && setup && customSetup) {
    steps.push({
      id: "custom-option",
      phase: "Customer launch",
      owner: "Developer",
      title: "Optional · use your own OAuth app",
      action:
        "If your customers need your branding or permissions outside the managed configuration, follow the toolkit’s custom setup instructions. " +
        customSetup.text +
        " Create a separate custom auth configuration with the provider-issued credentials and test it with a new connection.",
      doneWhen:
        "Your team has chosen to keep the managed route, or verified a test connection using its own OAuth app.",
      blocker:
        "Before migrating customers, confirm the custom app’s required verification, scopes and reauthorization path with the provider.",
      evidence: documented(setup),
    });
  }
  const approvalUnknown = managed
    ? "Ask the customer workspace administrator: can a test user install the managed app with the requested permissions?"
    : "Ask the provider's app review team: which approval applies to our permissions and distribution route, and who submits it?";
  if (admin) steps.push({
    id: "workspace-approval", phase: "Customer launch", owner: "Workspace admin",
    title: "Check the customer workspace’s install policy",
    action: admin.excerpt + " Ask the customer admin to check the intended app and permissions.",
    doneWhen: "A customer admin confirms the app is allowed or approves the installation request.",
    blocker: "Give the admin the app identity and the permissions requested on the consent screen.",
    evidence: documented(admin),
  });
  if (!managed || !admin) steps.push({
    id: "launch",
    phase: "Customer launch",
    owner: "Developer",
    title: managed ? "Confirm the managed app can be installed" :
      launchRoute === "own-pilot" ? "Confirm eligibility for the customer pilot" :
      launchRoute === "own-commercial" ? "Prepare the commercial distribution review" : "Check the approval path for this release",
    action: review ? (launchRoute === "own-pilot" ? "Use the provider’s pilot distribution instructions for your first external workspace. " :
      launchRoute === "own-commercial" ? "Open the provider’s commercial distribution requirements and prepare the submission. " : "") + review.excerpt : managed
      ? "Composio supplies the registration. Confirm the managed configuration covers your feature, then ask the customer workspace owner to try an installation."
      :
      "Give " +
      name +
      " developer support your exact permissions, account type and distribution route. Ask which approvals apply, who submits them, what evidence to prepare and the current review window.",
    doneWhen:
      "You have a provider policy or written answer covering this distribution route, and an owner for every required approval.",
    blocker:
      "Keep internal testing separate from customer rollout while the provider or customer administrator confirms eligibility.",
    evidence: review ? documented(review) : managed && modelSource ? documented(modelSource) : unknown(approvalUnknown),
  });
  const unknowns = [
    ...(!review && !(managed && admin) ? [approvalUnknown] : []),
    ...(timedReview
      ? []
      : [
          "Provider review turnaround is unverified. Build and test time excludes waiting for a provider or workspace administrator.",
        ]),
    "The agent inspected public sources. Credential creation, sign-in, consent, API execution and approval require a developer or administrator.",
  ];
  if (!hasProvider)
    unknowns.unshift(
      "The sourced setup guidance comes from Composio. Independent provider instructions for this toolkit and its permissions still need confirmation.",
    );
  if (!docs.page)
    unknowns.unshift(
      "The live toolkit page could not be read or matched to this slug. The recorded authentication methods come from the Composio directory snapshot.",
    );
  if (mismatch)
    unknowns.unshift(
      "The live toolkit and saved directory disagree on authentication methods. Confirm the current method before setup.",
    );
  if (path === "S2S_OAUTH2")
    unknowns.unshift(
      "The listed method authenticates a service. Support for end-user delegated connections has not been established.",
    );
  if (path === "DCR_OAUTH")
    unknowns.unshift(
      "Server acceptance of dynamic registration and any tenant-specific allowlisting have not been tested.",
    );
  const alternative = methods.filter((m) => m !== path);
  const methodNote = alternative.length
    ? " The directory also lists " +
      alternative.map((m) => labels[m] ?? m).join(", ") +
      ", which uses a separate configuration."
    : "";
  const guide: Guide = {
    versionId: crypto.randomUUID(),
    slug: "composio-" + target.slug.replace(/_/g, "-"),
    provider: name,
    toolkitSlug: target.slug,
    domain: site || "docs.composio.dev",
    scenarioId: launchRoute,
    scenario:
      (launchRoute === "own-pilot" ? "Your app · Customer pilot" :
       launchRoute === "own-commercial" ? "Your app · Commercial distribution" :
       managed ? "Composio-managed app · Customer installation" : requestedScenario) ||
      "A server-side web app connecting external users’ accounts",
    checkedAt,
    status: "partial",
    origin: "research",
    researchMethod: "extractive",
    summary:
      (mismatch || !path
        ? "Confirm the current authentication method for " +
          name +
          " before setup."
        : perUser
          ? "Connect a test account to " +
            name +
            " using " +
            mode +
            " " +
            labels[path!] +
            ". " +
            (managed
              ? "Composio supplies the registered OAuth app."
              : "Your team supplies the OAuth app.")
          : "Investigate " +
            name +
            " using its listed " +
            labels[path] +
            " method.") + methodNote,
    nextAction: steps[0].action,
    steps,
    sources,
    unknowns,
    difficulty:
      mismatch || !path
        ? unknown("Authentication methods need confirmation")
        : estimate(
            perUser
              ? managed
                ? "Managed setup · test connection required"
                : "Custom setup · provider registration required"
              : "Specialized setup · administrator or server operator may be needed",
          ),
    effort: !perUser || !docs.page || !operation || (!managed && !providerRegistration && !setup)
      ? unknown(
          "First-test effort is unconfirmed. Ask the app owner to confirm the registration path and a permitted test operation.",
        )
      : estimate(
          managed
            ? "Allow 15–45 minutes of developer time for a first test with a Composio project and eligible test account. Planning estimate."
            : "Allow 1–3 hours of developer time for registration, configuration and a first test if you have provider access. Planning estimate.",
        ),
    wait: timedReview
      ? {
          ...documented(timedReview),
          text:
            "If the cited submission applies, the provider reports: " +
            timedReview.excerpt,
        }
      : unknown(
          managed ? "Composio supplies the registration. Ask the customer admin whether installation needs approval and when they can review it."
          : "Provider review: ask the review team for the turnaround for this distribution route. Customer admin: confirm the install policy and expected response separately.",
        ),
  };
  return perUser && path === "OAUTH2" ? applyFirstRead(guide, read) : guide;
}

export async function researchDirectoryGuide(
  target: DirectoryResearchTarget,
  scenario: string,
  onProgress: (s: string) => void,
  signal: AbortSignal,
  checkedAt: string,
  alternatives?: Guide[],
) {
  if (
    !/^[a-z0-9_-]{1,110}$/.test(target.slug) ||
    target.toolkitUrl !== "https://docs.composio.dev/toolkits/" + target.slug
  )
    throw new ProviderIdentityError(
      "Choose a toolkit from the Composio directory.",
    );
  onProgress(
    "Checking the live " +
      target.name +
      " toolkit and Composio authentication instructions.",
  );
  const docs = await readToolkitDocuments(target, signal);
  onProgress(
    docs.page
      ? "Matched the toolkit slug. Checking independent provider documentation for " +
          target.name +
          "."
      : "The live toolkit could not be confirmed. Checking provider references against the saved directory entry.",
  );
  const { site, pages, facts } = await providerPassages(
    target,
    docs,
    signal,
    checkedAt,
  );
  signal.throwIfAborted();
  onProgress(
    "Checking source attribution, authentication method and the steps that need a developer.",
  );
  const read = docs.page?.operation && resolveFirstRead(pages, docs.page.operation.title);
  const compose = (route?: "own-pilot" | "own-commercial") =>
    composeDirectoryGuide(target, docs, site, facts, scenario, checkedAt, route, read);
  const guide = compose();
  if (guide.steps.some(s => s.id === "authorize") && (docs.page?.setup || facts.some(f => f.kind === "registration"))) {
    for (const [kind, route] of [["pilot", "own-pilot"], ["commercial", "own-commercial"]] as const) {
      if (facts.some(f => f.kind === kind))
        alternatives?.push(compose(route));
    }
  }
  return guide;
}

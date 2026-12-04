import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { ProviderIdentityError, resolveProvider } from "../src/lib/research/discovery";
import { collectEvidence } from "../src/lib/research/evidence";
import { deriveGuide } from "../src/lib/research/extractive";
import { parseDoc, rankLink } from "../src/lib/research/document";
import { refineGuide } from "../src/lib/research/model";
import {
  publicUrl,
  isPublicAddress,
  siteOf,
} from "../src/lib/research/public-url";

const checkedAt = "2026-12-04T09:00:00.000Z";

test("a provider-designated current manual supplies missing first-test steps", () => {
  const entry = parseDoc("https://api.stackexchange.com/docs/authentication",
    '<p>For current details visit the <a href="https://stackapps.com/help/api-authentication">API authentication help center</a>.</p>' +
    '<h2>OAuth</h2><p>OAuth applications request access on behalf of a user.</p><p>The redirect_uri must be registered.</p>' +
    '<p>An empty scope allows an app to identify a user via the /me method.</p>', "text/html");
  const manual = parseDoc("https://stackapps.com/help/api-authentication",
    '<h1>API Authentication</h1><p>The first step is to register an application on Stack Apps.</p>' +
    '<p>API keys are also required when using OAuth authentication.</p><p>Authorization Code with PKCE is recommended for web applications.</p>' +
    '<p>You will then authorize your app and return to the redirect URI.</p>' +
    '<p>POST the authorization code to https://stackoverflow.com/oauth/access_token for a token.</p>', "text/html");
  assert.equal(entry.links.find(l => l.url === manual.url)?.currentManual, true);
  const guide = (pages: typeof entry[]) => deriveGuide(identity, "", collectEvidence(pages, checkedAt), checkedAt);
  assert.equal(guide([entry]).effort.kind, "unknown");
  const complete = guide([entry, manual]);
  for (const id of ["registration","api-key","consent","exchange","pkce","test"])
    assert.ok(complete.steps.some(s => s.id === id), id);
  assert.match(complete.steps.find(s => s.id === "test")!.action, /\/me/);
  assert.equal(complete.effort.kind, "estimate");
});

test("registration, consent and token endpoints outrank incidental parameter descriptions", () => {
  const page = parseDoc("https://docs.fixture.org/oauth", [
    "# OAuth", "OAuth applications request access on behalf of a user.",
    "## Parameters", "redirect_uri must match the one used when registering the application.",
    "## Client registration", "Register your web application using POST /api/v1/apps to obtain its client ID.",
    "## Authorize the user", "To authorize a user, request GET /oauth/authorize in a browser.",
    "## Token exchange", "Use POST /oauth/token with the authorization code to obtain an access token.",
    "## Verify the grant", "Identify the signed-in user with GET /api/v1/accounts/verify_credentials.",
  ].join("\n\n"), "text/markdown");
  const guide = deriveGuide(identity, "", collectEvidence([page], checkedAt), checkedAt);
  for (const [id, expected] of [["registration", "POST /api/v1/apps"], ["consent", "GET /oauth/authorize"],
    ["exchange", "POST /oauth/token"], ["test", "/accounts/verify_credentials"]]) {
    assert.ok(guide.steps.find(s => s.id === id)?.action.includes(expected), id);
  }
});
const identity = {
  name: "Parchment",
  site: "parchment.com",
  entry: new URL("https://parchment.com/"),
};

test("a provider's numeric pilot limit shapes the release task even when its review wait is unknown", () => {
  const page = parseDoc("https://docs.parchment.com/oauth", [
    "# OAuth", "Applications use OAuth to access data on behalf of a user.",
    "Register your application in the developer console.",
    "## Data access", "API applications are limited to 10 users before requiring approval from the provider.",
  ].join("\n\n"), "text/markdown");
  const guide = deriveGuide(identity, "", collectEvidence([page], checkedAt), checkedAt);
  assert.match(guide.steps.find(s => s.id === "review")!.action, /10 users before requiring approval/);
  assert.equal(guide.wait.kind, "unknown");
});

function sampleGuide() {
  const doc = parseDoc(
    "https://docs.parchment.com/oauth",
    "" +
      "# OAuth\n\nOAuth applications can access the Parchment API on behalf of the user who grants access.\n\n" +
      "## Register your application\n\nVisit the developer console and select Register application to create your OAuth app.\n\n" +
      "## User consent\n\nThe authorization endpoint asks the user to approve access to their account.\n\n" +
      "## Redirect URI\n\nRegister your redirect URI at the developer console before attempting authorization.\n",
    "text/markdown",
  );
  return deriveGuide(
    identity,
    "External web app",
    collectEvidence([doc], checkedAt),
    checkedAt,
  );
}

test("limits outbound documentation URLs and pins only globally routable addresses", () => {
  for (const candidate of [
    "http://docs.real.com/",
    "https://127.0.0.1/",
    "https://[::1]/",
    "https://docs.local/",
    "https://user:secret@docs.real.com/",
    "https://docs.real.com:8443/",
  ]) {
    assert.equal(publicUrl(candidate), undefined);
  }
  assert.equal(siteOf(new URL("https://foo.github.io")), "foo.github.io");
  for (const addr of [
    "127.0.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "::ffff:10.0.0.1",
    "::1",
    "fd00::1",
  ])
    assert.equal(isPublicAddress(addr), false);
  assert.equal(isPublicAddress("1.1.1.1"), true);
});

test("extracted steps reference captured passages and omit an unconfirmed SLA", () => {
  const guide = sampleGuide();
  assert.ok(guide.steps.length >= 2);
  assert.match(guide.nextAction, /developer console/i);
  assert.equal(guide.wait.kind, "unknown");
  assert.equal(guide.status, "partial");
  const ids = new Set(guide.sources.map((s) => s.id));
  for (const step of guide.steps)
    assert.ok(step.evidence.sourceIds.every((id) => ids.has(id)));
});

test("a directory entry and a vendor's own social login cannot establish delegated OAuth", () => {
  const index = parseDoc(
    "https://docs.parchment.com/llms.txt",
    "# Docs\n\nRegister your OAuth app and redirect URI to authorize user access to the API.",
    "text/plain",
  );
  const login = parseDoc(
    "https://parchment.com/docs/login",
    "# Login\n\nSign in with Google using OAuth to access your existing application.",
    "text/markdown",
  );
  const guide = deriveGuide(
    identity,
    "External web app",
    collectEvidence([index, login], checkedAt),
    checkedAt,
  );
  assert.equal(guide.status, "partial");
  assert.equal(guide.steps.length, 0);
  assert.equal(guide.wait.kind, "unknown");
});

test("OpenAPI Markdown descriptions preserve scope and callback identifiers", () => {
  const doc = parseDoc(
    "https://developer.parchment.com/openapi.json",
    JSON.stringify({
      openapi: "3.0.0",
      info: {
        title: "Parchment API",
        description:
          "# OAuth\n\nRegister the redirect_uri and request\nthe feature_read scope in your OAuth client.",
      },
    }),
    "application/json",
  );
  assert.ok(
    doc.blocks.some(
      (block) =>
        block.text.includes("redirect_uri") &&
        block.text.includes("the feature_read scope"),
    ),
  );
});

test("independent reviewer can reject model prose without altering the evidence", async () => {
  const guide = sampleGuide();
  let calls = 0;
  const server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      calls++;
      const content =
        calls === 1
          ? {
              steps: [
                {
                  id: "registration",
                  title: "Set up your client",
                  action:
                    "Register your app from the provider's developer console.",
                },
                {
                  id: "consent",
                  title: "Wait for approval",
                  action: "Wait six weeks for approval before testing consent.",
                },
              ],
            }
          : { approvedIds: ["registration"] };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(content) } }],
        }),
      );
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const before = process.env.OPENAI_BASE_URL;
  try {
    process.env.OPENAI_BASE_URL =
      "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/v1";
    const result = await refineGuide(
      guide,
      () => {},
      AbortSignal.timeout(4000),
    );
    assert.equal(calls, 2);
    assert.equal(result.researchMethod, "model-reviewed");
    assert.equal(
      result.steps.find((s) => s.id === "registration")?.title,
      "Set up your client",
    );
    assert.equal(
      result.steps.find((s) => s.id === "consent")?.title,
      guide.steps.find((s) => s.id === "consent")?.title,
    );
    assert.deepEqual(result.sources, guide.sources);
  } finally {
    if (before === undefined) delete process.env.OPENAI_BASE_URL;
    else process.env.OPENAI_BASE_URL = before;
    await new Promise<void>((done, fail) =>
      server.close((e) => (e ? fail(e) : done())),
    );
  }
});

test("explicit lack of provider OAuth takes precedence over registration references", () => {
  const page = parseDoc(
    "https://parchment.com/docs/api",
    "# API authentication\n\nOur API does not support OAuth for delegated user access.\n\nRegister your application in the developer portal to use our API key service.\n\nAdd a callback URL when configuring the application.",
    "text/markdown",
  );
  const result = deriveGuide(
    identity,
    "External customers",
    collectEvidence([page], checkedAt),
    checkedAt,
  );
  assert.equal(result.steps.length, 0);
  assert.ok(
    result.sources.some((s) => s.excerpt.includes("does not support OAuth")),
  );
  assert.equal(result.status, "partial");
});

test("an internal test exemption and listing response estimate leave public launch unresolved", () => {
  const base = sampleGuide();
  const docs = parseDoc(
    "https://docs.parchment.com/developers/oauth",
    "# OAuth\n\nOAuth lets your application access the Parchment API on behalf of a user.\n\nRegister your application in the developer console to request user authorization.\n\n## Submit for review\n\nIf you are testing an internal tool, you can create an OAuth app without submitting it for review.\n\n## Submission timing\n\nWe aim to respond to review submissions within one week. </Callout>",
    "text/markdown",
  );
  const guide = deriveGuide(
    identity,
    base.scenario,
    collectEvidence([docs], checkedAt),
    checkedAt,
  );
  assert.equal(guide.wait.kind, "documented");
  assert.equal(guide.status, "partial");
  assert.ok(guide.unknowns.some((s) => s.includes("direct customer installs")));
  assert.ok(guide.sources.every((s) => !s.excerpt.includes("<")));
});

test("an applicant deadline does not establish provider review time", () => {
  const doc = parseDoc(
    "https://docs.parchment.com/api/developer",
    "# API developer guide\n\n## Production approval\n\nOnce your app has connected 50 users, you will have two weeks to apply for and receive production status approval.",
    "text/markdown",
  );
  assert.equal(
    collectEvidence([doc], checkedAt).some((f) => f.kind === "wait"),
    false,
  );
});

test("a server-side app receives only instructions backed by its own OAuth flow", () => {
  const oauth = parseDoc("https://parchment.com/docs/oauth", [
    "<article><h1>OAuth applications</h1>",
    "<p>OAuth applications can request API access on behalf of a user.</p>",
    "<h2>Register an OAuth application</h2>",
    "<p>Manage your OAuth applications from your developer account settings.</p>",
    "<h2>Web authorization code flow</h2>",
    "<p>Authorization code with PKCE is recommended for new web integrations.</p>",
    "<p>The user reviews the requested permissions and approves your authorization request.</p>",
    "<p>After consent, exchange the authorization code for an access token.</p>",
    "<h2>QR code device authorization grant</h2><h3>Request access</h3>",
    "<p>Visit the dashboard to register your app and contact support for device approval.</p>",
    "<p>PKCE is required for every device client registered for QR code login.</p>",
    "<h2>Scopes</h2><p>games:read lists games the user is developing. Grants access to the catalog API.</p>",
    "</article>",
  ].join(""), "text/html");
  const manifest = parseDoc("https://parchment.com/docs/app-manifest",
    "# App manifest\n\nEnable sandbox opt-in to isolate your game's launch actions.", "text/markdown");
  const guide = deriveGuide(identity, "External web app", collectEvidence([oauth, manifest], checkedAt), checkedAt);
  const passage = (id: string) => guide.steps.find(step => step.id === id)?.evidence.text ?? "";
  assert.match(passage("registration"), /account settings/);
  assert.match(guide.nextAction, /account settings/);
  assert.match(passage("pkce"), /recommended for new web integrations/);
  assert.match(passage("consent"), /approves your authorization request/);
  assert.match(passage("exchange"), /exchange the authorization code for an access token/i);
  assert.equal(guide.steps.some(step => step.id === "test"), false);
  assert.ok(guide.sources.every(source => !/device approval|sandbox opt-in/.test(source.excerpt)));
});

test("an adjacent scope, app sandbox or device-only guide cannot stand in for a web setup step", () => {
  const doc = parseDoc("https://parchment.com/docs/api/oauth", [
    "# OAuth",
    "Applications use OAuth to request API access on behalf of a user.",
    "## Callback",
    "Register the redirect URI that matches the callback URL in your authorization request.",
    "## Game scopes",
    "games:read – List the games the user is developing. Grants access to the game catalog.",
    "## App sandbox",
    "Sandbox launch mode runs the game inside an isolated development environment.",
    "## Device authorization grant",
    "### Registration",
    "Visit the dashboard to create your app and request access to the device platform.",
    "### Testing",
    "Exchange the device authorization code for a token after scanning the QR code.",
  ].join("\n\n"), "text/markdown");
  const guide = deriveGuide(identity, "External web app", collectEvidence([doc], checkedAt), checkedAt);
  assert.deepEqual(guide.steps.map(step => step.id), ["redirect"]);
  assert.ok(guide.unknowns.some(question => /registration/i.test(question)));
});

test("one passage can support registration and a PKCE requirement without losing either instruction", () => {
  const doc = parseDoc(identity.entry.href + "oauth", [
    "# OAuth for web apps",
    "Visit Settings → API to register your OAuth app. PKCE is required for all clients.",
    "Your users grant permission for the app to access their account.",
  ].join("\n\n"), "text/markdown");
  const guide = deriveGuide(identity, "External web app", collectEvidence([doc], checkedAt), checkedAt);
  const ids = new Set(guide.sources.map(source => source.id));
  assert.equal(ids.size, guide.sources.length);
  for (const id of ["registration", "pkce"]) {
    const step = guide.steps.find(step => step.id === id);
    assert.ok(step);
    assert.match(step.evidence.text, /Visit Settings/);
  }
});

test("a watch-only PKCE requirement and an optional web parameter do not require PKCE for web clients", () => {
  const doc = parseDoc(identity.entry.href + "oauth", [
    "# OAuth", "OAuth lets your application request API access on behalf of a user.",
    "## Registration", "Register an application in the developer portal for this API.",
    "## Parameters", "PKCE is not required for confidential web clients.",
    "## Device authorization grant", "### Configuration", "PKCE is required for all watch clients.",
  ].join("\n\n"), "text/markdown");
  assert.equal(collectEvidence([doc], checkedAt).some(f => f.kind === "pkce"), false);
});

test("a bare app name uses an exact product entity and its current official website", async t => {
  const responses = [
    {search: [
      {id: "Q12", label: "Parchment", description: "journaling app for iOS and Android"},
      {id: "Q13", label: "Parchment", description: "family name"},
      {id: "Q14", label: "Parchment Plus", description: "journaling platform"},
    ]},
    {entities: {Q12: {claims: {P856: [
      {rank: "deprecated", mainsnak: {datavalue: {value: "https://old-parchment.com/"}}},
      {rank: "normal", mainsnak: {datavalue: {value: "https://parchment-journals.net/"}}},
    ]}}}},
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json(responses.shift()));
  const product = await resolveProvider("Parchment", new AbortController().signal);
  assert.equal(product.site, "parchment-journals.net");
  assert.equal(responses.length, 0);
});

test("multiple current official sites for an exact bare-name result require clarification", async t => {
  const responses = [
    {search: [{id: "Q12", label: "Parchment", description: "journaling software"}]},
    {entities: {Q12: {claims: {P856: [
      {rank: "normal", mainsnak: {datavalue: {value: "https://first-journal.net/"}}},
      {rank: "normal", mainsnak: {datavalue: {value: "https://second-journal.org/"}}},
    ]}}}},
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json(responses.shift()));
  await assert.rejects(resolveProvider("Parchment", new AbortController().signal), error =>
    error instanceof ProviderIdentityError && error.message.includes("first-journal.net") && error.message.includes("second-journal.org"));
});

test("a product described by its function can be identified by an exact official domain", async t => {
  const responses = [
    { search: [{id: "Q12", label: "Gitea", description: "free forge based on git written in Go"}] },
    { entities: { Q12: { claims: { P856: [{rank: "normal", mainsnak: {datavalue: {value: "https://about.gitea.com/"}}}] } } } },
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json(responses.shift()));
  assert.equal((await resolveProvider("Gitea", new AbortController().signal)).site, "gitea.com");
});

test("an OAuth provider guide outranks API operations for managing an existing app", () => {
  assert.ok(rankLink("https://docs.example.org/development/oauth2-provider/", "OAuth2 Provider") >
    rankLink("https://docs.example.org/api/operations/oauth2-app", "Update an OAuth2 application"));
});

test("a customer OAuth guide cites production registration and consent without mixing in password tests or plugin form rules", () => {
  const doc = parseDoc("https://vendor.example/developer/oauth", [
    "# OAuth for developers",
    "## Prerequisites", "To get your client credentials, register a new application in the provider’s applications manager.",
    "## Authorization request", "Direct users to the authorization endpoint with the required parameters.",
    "## Password Grant (Development & Testing Only)", "If you have two-factor authentication enabled, create an Application Password in security settings.",
    "Automated testing where user authorization simulation is impractical.",
  ].join("\n\n"), "text/markdown");
  const vendor = parseDoc("https://vendor.example/developer/marketplace/vendor-agreement", [
    "# Developer marketplace vendor agreement", "## Implement nonces",
    "If your plugin allows users to submit data on the public side, you must verify their identity.",
  ].join("\n\n"), "text/markdown");
  const facts = collectEvidence([doc, vendor], checkedAt);
  assert.match(facts.find(f => f.kind === "registration")!.excerpt, /applications manager/);
  assert.match(facts.find(f => f.kind === "consent")!.excerpt, /authorization endpoint/);
  assert.ok(!facts.some(f => f.kind === "review" || /password/i.test(f.section)));
});

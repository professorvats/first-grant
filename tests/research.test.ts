import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { collectEvidence } from "../src/lib/research/evidence";
import { deriveGuide } from "../src/lib/research/extractive";
import { parseDoc } from "../src/lib/research/document";
import { refineGuide } from "../src/lib/research/model";
import {
  publicUrl,
  isPublicAddress,
  siteOf,
} from "../src/lib/research/public-url";

const checkedAt = "2026-12-04T09:00:00.000Z";
const identity = {
  name: "Parchment",
  site: "parchment.com",
  entry: new URL("https://parchment.com/"),
};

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

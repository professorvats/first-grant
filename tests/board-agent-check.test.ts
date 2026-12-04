import assert from "node:assert/strict";
import { test } from "node:test";
import { seedGuides } from "../src/data/guides";
import { POST } from "../src/app/api/guides/[versionId]/agent/route";
import { runBoardAgentCheck } from "../src/lib/board-agent-check";
import type { download } from "../src/lib/research/network";
import type { Guide, Source } from "../src/lib/types";

const signal = new AbortController().signal;
const drive = seedGuides.find((g) => g.scenarioId === "picked-files")!;
const notion = seedGuides.find((g) => g.slug === "notion")!;
const toolkit = "https://docs.composio.dev/toolkits/";
const provider = "https://developers.buffer.com/guides/authentication.html";
const portal = "https://publish.buffer.com/settings/api";
const excerpt = "Visit Settings → API to register your app.";
const passage =
  '<li>Visit <a href="' +
  portal +
  '">Settings → API</a> to register your app.</li>';
const markup = (content: string) =>
  "<html><body><h2>Requirements</h2><ul>" + content + "</ul></body></html>";
const registration: Source = {
  id: "provider-registration",
  checkedAt: drive.checkedAt,
  title: "OAuth guide",
  section: "Requirements",
  url: provider + "#requirements",
  excerpt,
};
const custom: Guide = {
  ...drive,
  origin: "research",
  domain: "buffer.com",
  toolkitSlug: "buffer",
  sources: [{ ...registration, id: "toolkit" }, registration],
};
const independent: Guide = {
  ...custom,
  toolkitSlug: undefined,
  steps: [
    {
      ...drive.steps[0],
      id: "registration",
      evidence: {
        kind: "documented",
        text: excerpt,
        sourceIds: [registration.id],
      },
    },
  ],
};
const md = (slug: string, methods = "OAUTH2", managed = false) =>
  "# Toolkit\n- **Slug:** `" +
  slug +
  "`\n- **Auth:** " +
  methods +
  "\n- **Composio-managed OAuth available?** " +
  (managed ? "Yes" : "No");
type Pages = Record<
  string,
  { body?: string; redirect?: string; mime?: string }
>;

function fake(pages: Pages) {
  const calls: { url: string; accept?: string }[] = [];
  const read: typeof download = async (url, sig, allow, _limit, accept) => {
    calls.push({ url, accept });
    sig.throwIfAborted();
    if (!allow(new URL(url))) throw new Error("outside approved source");
    const p = pages[url];
    if (!p || (p.redirect && !allow(new URL(p.redirect))))
      throw new Error("unavailable");
    return { url, body: p.body ?? "", mime: p.mime ?? "text/html" };
  };
  return { read, calls };
}
const calendar: Guide = { ...custom, toolkitSlug: "googlecalendar" };
const calendarMd = { body: md("googlecalendar", "OAUTH2, S2S_OAUTH2", true) };
function methodRecord(slug: string, managed: string[]) {
  const record = {
    toolkit: {
      slug,
      authSchemes: ["OAUTH2", "S2S_OAUTH2"],
      composioManagedAuthSchemes: managed,
    },
  };
  const row = "a3:" + JSON.stringify(["$", "$L12", null, record]) + "\n";
  return (
    "<script>self.__next_f.push(" + JSON.stringify([1, row]) + ")</script>"
  );
}

test("the exact scope must occur in the identified Drive files.get method", async () => {
  const url = "https://www.googleapis.com/discovery/v1/apis/drive/v3/rest";
  const scope = "https://www.googleapis.com/auth/drive.file";
  const method = { id: "drive.files.get", httpMethod: "GET", scopes: [scope] };
  const api = (get: object) =>
    fake({
      [url]: {
        body: JSON.stringify({
          name: "drive",
          version: "v3",
          resources: { files: { methods: { get, list: method } } },
        }),
      },
    }).read;
  const result = await runBoardAgentCheck(drive, signal, api(method));
  assert.equal(result.status, "verified");
  assert.match(result.message, /drive.file.+files.get/);
  assert.ok(Number.isFinite(Date.parse(result.checkedAt)));
  for (const patch of [
    { scopes: [] },
    { id: "drive.files.list" },
    { httpMethod: "POST" },
  ]) {
    assert.equal(
      (await runBoardAgentCheck(drive, signal, api({ ...method, ...patch })))
        .status,
      "blocked",
    );
  }
  assert.equal(
    (
      await runBoardAgentCheck(
        { ...drive, scenarioId: "whole-drive" },
        signal,
        api(method),
      )
    ).status,
    "blocked",
  );
});

test("an anonymous portal distinguishes sign-in redirects and forms from a shell or untrusted redirect", async () => {
  const url = "https://app.notion.com/developers/connections";
  for (const [page, status, words] of [
    [
      { redirect: "https://app.notion.com/login?next=%2Fdevelopers" },
      "verified",
      /redirected.*sign-in/,
    ],
    [
      { body: '<form><h1>Sign in</h1><input type="email"></form>' },
      "verified",
      /sign-in form/,
    ],
    [
      { body: '<form><input name="client_name"></form>' },
      "verified",
      /registration form/,
    ],
    [
      {
        body: '<html><body><div id="app"></div><script src="app.js"></script></body></html>',
      },
      "blocked",
      /JavaScript shell/,
    ],
    [
      { body: "<h1>Sign in</h1><p>Browse our apps</p>" },
      "blocked",
      /did not identify/,
    ],
    [
      { redirect: "https://unrelated.dev/login" },
      "blocked",
      /could not confirm/,
    ],
  ] as const) {
    const result = await runBoardAgentCheck(
      notion,
      signal,
      fake({ [url]: page }).read,
    );
    assert.equal(result.status, status);
    assert.match(result.message, words);
    assert.equal(result.handoffUrl, url);
  }
});

test("mixed toolkit methods need the current matching product’s method-level registration ownership", async () => {
  const url = toolkit + "googlecalendar";
  for (const [record, verified] of [
    [methodRecord("googlecalendar", ["OAUTH2"]), true],
    [methodRecord("googlecalendar", ["S2S_OAUTH2"]), false],
    [methodRecord("anotherproduct", ["OAUTH2"]), false],
    ["<h1>Composio managed OAuth available</h1>", false],
  ] as const) {
    const { read, calls } = fake({
      [url + ".md"]: calendarMd,
      [url]: { body: record },
    });
    const result = await runBoardAgentCheck(calendar, signal, read);
    assert.equal(result.status, verified ? "verified" : "blocked");
    assert.deepEqual(
      calls.map((c) => c.accept),
      ["text/markdown", "text/html"],
    );
    if (verified) {
      assert.match(
        result.message,
        /Composio supplies the OAuth app for OAuth 2\.0 \(OAUTH2\)/,
      );
      assert.match(
        result.message,
        /You supply the OAuth app for server-to-server OAuth 2\.0 \(S2S_OAUTH2\)/,
      );
      assert.equal(result.handoffStepId, "auth-config");
      assert.match(result.handoffUrl!, /^https:\/\/dashboard.composio.dev\//);
    }
  }
});

test("a custom toolkit follows only the settings link attached to the saved registration passage", async () => {
  const url = toolkit + "buffer";
  const pages = {
    [url + ".md"]: { body: md("buffer") },
    [provider]: { body: markup(passage) },
    [portal]: { redirect: "https://login.buffer.com/login?redirect=settings" },
  };
  const { read, calls } = fake(pages);
  const check = await runBoardAgentCheck(custom, signal, read);
  assert.equal(check.status, "verified");
  assert.equal(check.url, url);
  assert.match(check.message, /You supply.*OAuth 2\.0/);
  assert.match(check.message, /redirected the anonymous request to sign-in/);
  assert.equal(check.handoffUrl, portal);
  assert.equal(check.handoffStepId, "register");
  assert.deepEqual(
    calls.map((c) => c.url),
    [url + ".md", provider, portal],
  );
  for (const html of [
    markup(
      "<li>" +
        excerpt +
        '</li><li><a href="' +
        portal +
        '">An unrelated dashboard link</a></li>',
    ),
    markup(passage.replace(portal, "https://third-party.dev/settings/api")),
    markup(passage.replace(portal, "https://publish.buffer.com/oauth/revoke")),
  ]) {
    const docsOnly = fake({ ...pages, [provider]: { body: html } });
    const result = await runBoardAgentCheck(custom, signal, docsOnly.read);
    assert.equal(result.handoffUrl, registration.url);
    assert.equal(docsOnly.calls.length, 2);
  }
  const conflicting = fake({
    ...pages,
    [url + ".md"]: { body: md("another") },
  });
  assert.equal(
    (await runBoardAgentCheck(custom, signal, conflicting.read)).status,
    "blocked",
  );
  assert.equal(conflicting.calls.length, 1);
});

test("free-text registration must still appear in the cited section on the official site", async () => {
  const run = (guide: Guide, body: string) =>
    runBoardAgentCheck(guide, signal, fake({ [provider]: { body } }).read);
  const truncated = {
    ...independent,
    sources: [
      { ...registration, excerpt: "Visit Settings → API to register…" },
    ],
  };
  const result = await run(truncated, markup(passage));
  assert.equal(result.status, "verified");
  assert.equal(result.handoffStepId, "registration");
  assert.equal(result.url, registration.url);
  assert.equal(
    (
      await run(
        independent,
        markup(passage).replace("Requirements", "Deprecated instructions"),
      )
    ).status,
    "blocked",
  );
  assert.equal(
    (
      await run(
        independent,
        markup("<li>Visit the portal to reset the app password.</li>"),
      )
    ).status,
    "blocked",
  );
  const noFetch = fake({});
  assert.equal(
    (
      await runBoardAgentCheck(
        { ...independent, domain: "unrelated.dev" },
        signal,
        noFetch.read,
      )
    ).status,
    "blocked",
  );
  assert.equal(noFetch.calls.length, 0);
});

test("board check route rejects supplied input or foreign origin, and reports invalid guides", async () => {
  const base = "https://firstgrant.dev/api/guides/drive-picked-v1/agent";
  const params = { params: Promise.resolve({ versionId: "drive-picked-v1" }) };
  for (const r of [
    new Request(base, {
      method: "POST",
      body: '{"url":"https://example.org"}',
    }),
    new Request(base + "?url=https://example.org", { method: "POST" }),
  ]) {
    assert.equal((await POST(r, params)).status, 400);
  }
  assert.equal(
    (
      await POST(
        new Request(base, {
          method: "POST",
          headers: { origin: "https://unrelated.dev" },
        }),
        params,
      )
    ).status,
    403,
  );
  // A server adapter can represent the empty POST as a stream with zero bytes.
  const empty = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array());
      c.close();
    },
  });
  const missing = await POST(
    new Request(base, {
      method: "POST",
      body: empty,
      duplex: "half",
    } as RequestInit),
    { params: Promise.resolve({ versionId: "invalid!" }) },
  );
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cache-control"), "no-store");
});

test("disconnect returns a blocked observation even if the underlying resolver has not returned", async () => {
  const controller = new AbortController();
  const pending = runBoardAgentCheck(
    drive,
    controller.signal,
    () => new Promise(() => {}),
  );
  controller.abort();
  const result = await pending;
  assert.equal(result.status, "blocked");
  assert.match(result.message, /interrupted/);
});

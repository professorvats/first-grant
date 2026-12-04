import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bufferCallbackOrigin,
  startBufferLink,
} from "../src/lib/buffer-provider";

const root = "https://backend.composio.dev/api/v3/";
const config = {
  id: "ac_buffer",
  name: "Buffer staging",
  toolkit: { slug: "buffer" },
  auth_scheme: "OAUTH2",
  is_composio_managed: false,
  status: "ENABLED",
};
const apiKey = "test-project-key-shall-not-escape";
const userId = "generated-first-grant-test-user";
const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
const link = {
  connected_account_id: "ca_sample",
  redirect_url: "https://connect.composio.dev/link/lk_fixture",
  expires_at: expiresAt,
  link_token: "another-sensitive-token",
};
const signal = new AbortController().signal;
const keyFields = { apiKey, userId, signal };

type Call = { url: URL; method: string; body: unknown };
type Reply = Response | (() => Response);
function fixtures(...responses: Reply[]) {
  const calls: Call[] = [];
  const fetcher: typeof fetch = async (target, init) => {
    const url = new URL(String(target));
    const method = String(init?.method);
    assert.equal(url.origin, "https://backend.composio.dev");
    assert.ok(!url.href.includes(apiKey) && !url.href.includes(userId));
    assert.equal(url.username, "");
    assert.equal(url.password, "");
    assert.equal(init?.redirect, "manual");
    assert.equal(init.cache, "no-store");
    assert.equal(init.credentials, "omit");
    assert.equal(init.referrerPolicy, "no-referrer");
    assert.equal(new Headers(init.headers).get("x-api-key"), apiKey);
    assert.ok(init.signal);
    calls.push({
      url,
      method,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const response = responses.shift();
    if (!response) throw new Error("unexpected extra request");
    return typeof response === "function" ? response() : response;
  };
  return { calls, fetcher };
}
const list = (
  items: unknown[],
  next_cursor: string | null = null,
  extra: object = {},
) => Response.json({ items, next_cursor, ...extra });
const created = (fields: Partial<typeof link> = {}) =>
  Response.json({ ...link, ...fields }, { status: 201 });

test("auto-selection checks every page and creates exactly one link for the one eligible config", async () => {
  const { calls, fetcher } = fixtures(
    list(
      [
        { ...config, id: "ac_other", toolkit: { slug: "linear" } },
        { ...config, id: "ac_disabled", status: "DISABLED" },
      ],
      "cursor_2",
    ),
    list([config]),
    created(),
  );
  const result = await startBufferLink({ ...keyFields, fetcher });
  assert.deepEqual(result, {
    status: "started",
    accountId: "ca_sample",
    authConfigId: config.id,
    redirectUrl: link.redirect_url,
    expiresAt,
  });
  assert.deepEqual(
    calls.map((c) => c.method),
    ["GET", "GET", "POST"],
  );
  assert.equal(calls[0].url.pathname, "/api/v3/auth_configs");
  assert.deepEqual(Object.fromEntries(calls[0].url.searchParams), {
    toolkit_slug: "buffer",
    is_composio_managed: "false",
    show_disabled: "false",
    limit: "50",
  });
  assert.equal(calls[1].url.searchParams.get("cursor"), "cursor_2");
  assert.equal(calls[2].url.href, root + "connected_accounts/link");
  assert.deepEqual(calls[2].body, {
    auth_config_id: config.id,
    user_id: userId,
  });
  assert.ok(!JSON.stringify(result).includes(link.link_token));
});

test("pinned selection re-reads the exact auth config, rejects managed/non-Buffer/disabled and never posts on a mismatch", async () => {
  for (const delta of [
    { id: "ac_other" },
    { toolkit: { slug: "github" } },
    { auth_scheme: "API_KEY" },
    { status: "DISABLED" },
    { is_composio_managed: true },
    { auth_scheme: null },
    { is_composio_managed: null },
  ]) {
    const mock = fixtures(Response.json({ ...config, ...delta }));
    const result = await startBufferLink({
      ...keyFields,
      authConfigId: config.id,
      fetcher: mock.fetcher,
    });
    assert.ok(result.status === "input" || result.status === "retry");
    assert.equal(result.writeAttempted, undefined);
    assert.deepEqual(
      mock.calls.map((c) => c.url.href),
      [root + "auth_configs/ac_buffer"],
    );
  }
  const mock = fixtures(Response.json(config), created());
  assert.equal(
    (
      await startBufferLink({
        ...keyFields,
        authConfigId: config.id,
        fetcher: mock.fetcher,
      })
    ).status,
    "started",
  );
  assert.deepEqual(
    mock.calls.map((c) => c.method),
    ["GET", "POST"],
  );
});

test("multiple eligible configs yield just safe IDs and labels, and none gives actionable instructions", async () => {
  const second = {
    ...config,
    id: "ac_buffer_two",
    name: "Other production config",
  };
  const secretFields = {
    credentials: { client_secret: apiKey },
    creator: userId,
    shared_credentials: { extra: link.link_token },
  };
  const mock = fixtures(
    list([
      { ...config, name: apiKey, ...secretFields },
      { ...config, name: apiKey, ...secretFields },
      { ...second, ...secretFields },
    ]),
  );
  const result = await startBufferLink({ ...keyFields, fetcher: mock.fetcher });
  assert.equal(result.status, "choose");
  assert.deepEqual(result.configs, [
    { id: config.id, name: "Buffer OAuth configuration" },
    { id: second.id, name: second.name },
  ]);
  assert.ok(
    !JSON.stringify(result).includes(apiKey) &&
      !JSON.stringify(result).includes(userId) &&
      !JSON.stringify(result).includes(link.link_token),
  );
  assert.equal(mock.calls.length, 1);
  const empty = fixtures(
    list([
      { ...config, auth_scheme: "API_KEY" },
      { ...config, is_composio_managed: true },
    ]),
  );
  const error = await startBufferLink({ ...keyFields, fetcher: empty.fetcher });
  assert.equal(error.status, "input");
  assert.match(error.message, /Create or enable a custom Buffer OAuth 2.0/);
  assert.equal(empty.calls.length, 1);
});

test("incomplete and repeated pagination can never silently prove a unique selection", async () => {
  for (const replies of [
    [list([config], "next"), list([config], "next")],
    [list([config], null, { total_pages: 3, current_page: 1 })],
    [list([config], "https://another.dev/cursor")],
    Array.from({ length: 5 }, (_, i) => list([config], "next" + i)),
    [
      list([
        config,
        { ...config, id: "ac_unconfirmed", is_composio_managed: undefined },
      ]),
    ],
  ]) {
    const mock = fixtures(...replies);
    const result = await startBufferLink({
      ...keyFields,
      fetcher: mock.fetcher,
    });
    assert.ok(result.status === "retry" || result.status === "choose");
    assert.ok(mock.calls.every((c) => c.method === "GET"));
    assert.ok(mock.calls.length <= 5);
  }
});

test("any ambiguous write yields a terminal uncertain without replay or returning raw errors or foreign links", async () => {
  for (const response of [
    () => {
      throw new Error(apiKey);
    },
    new Response(link.link_token, {
      status: 307,
      headers: { location: "https://evil.dev" },
    }),
    new Response("server error " + apiKey, { status: 502 }),
    Response.json({ ...link, error: apiKey }, { status: 200 }),
    new Response("not-json", { status: 201 }),
    new Response("x".repeat(33000), {
      status: 201,
      headers: { "content-type": "application/json" },
    }),
    ...[
      "https://connect.composio.dev.evil.org/link/lk_abc",
      "https://connect.composio.dev@evil.dev/link/lk_abc",
      "https://other.composio.dev/link/lk_abc",
      "http://connect.composio.dev/link/lk_abc",
      "https://connect.composio.dev/mcp",
      "https://connect.composio.dev/link/lk_abc?next=evil",
      "https://connect.composio.dev/link/lk_abc#top",
      "https://user:pw@connect.composio.dev/link/lk_a",
      "https://connect.composio.dev:444/link/lk_a",
      "https://connect.composio.dev/link/" + apiKey,
    ].map((redirect_url) => created({ redirect_url })),
    created({ connected_account_id: "ac_foo" }),
    created({ expires_at: "2001-01-01T00:00:00Z" }),
    created({ expires_at: "unknown" }),
  ]) {
    const mock = fixtures(Response.json(config), response);
    const result = await startBufferLink({
      ...keyFields,
      authConfigId: config.id,
      fetcher: mock.fetcher,
    });
    assert.equal(result.status, "uncertain");
    assert.deepEqual(
      mock.calls.map((c) => c.method),
      ["GET", "POST"],
    );
    assert.match(result.message, /may have created/);
    assert.ok(
      !JSON.stringify(result).includes(apiKey) &&
        !JSON.stringify(result).includes(link.link_token),
    );
  }
});

test("explicit rejected writes stay distinguishable from pre-write errors", async () => {
  for (const code of [400, 401, 403, 404, 422, 429]) {
    const mock = fixtures(
      Response.json(config),
      new Response("provider error " + apiKey, { status: code }),
    );
    const result = await startBufferLink({
      ...keyFields,
      authConfigId: config.id,
      fetcher: mock.fetcher,
    });
    assert.ok(result.status === "input" || result.status === "retry");
    assert.equal(result.writeAttempted, true);
    assert.equal(result.status, code === 429 ? "retry" : "input");
    assert.equal(mock.calls.length, 2);
    assert.ok(!result.message.includes(apiKey));
  }
  for (const response of [
    new Response("no key", { status: 401 }),
    new Response("moved", { status: 302 }),
    new Response("error", { status: 503 }),
  ]) {
    const mock = fixtures(response);
    const result = await startBufferLink({
      ...keyFields,
      fetcher: mock.fetcher,
    });
    assert.ok(result.status === "input" || result.status === "retry");
    assert.equal(result.writeAttempted, undefined);
    assert.equal(mock.calls.length, 1);
  }
});

test("invalid IDs, malformed header values and cancellation never reach the link endpoint", async () => {
  for (const delta of [
    { authConfigId: "ac_../bad" },
    { authConfigId: "ac_a?next=b" },
    { apiKey: "two\nheaders" },
    { userId: " " },
    { userId: apiKey },
    { signal: AbortSignal.abort() },
  ]) {
    const mock = fixtures();
    const result = await startBufferLink({
      ...keyFields,
      ...delta,
      fetcher: mock.fetcher,
    });
    assert.ok(result.status === "input" || result.status === "retry");
    assert.equal(mock.calls.length, 0);
  }
  const abort = new AbortController();
  const mock = fixtures(() => {
    abort.abort();
    return Response.json(config);
  });
  const result = await startBufferLink({
    ...keyFields,
    authConfigId: config.id,
    signal: abort.signal,
    fetcher: mock.fetcher,
  });
  assert.equal(result.status, "retry");
  assert.equal(result.writeAttempted, undefined);
  assert.deepEqual(
    mock.calls.map((c) => c.method),
    ["GET"],
  );
});

test("only a configured canonical HTTPS origin adds the fixed return path", async () => {
  assert.equal(bufferCallbackOrigin(undefined), undefined);
  for (const origin of [
    "https://workspace.example.org",
    "https://workspace.example.org/",
    "https://workspace.example.org:8443/",
  ]) {
    const canonical = new URL(origin).origin;
    assert.equal(bufferCallbackOrigin(origin), canonical);
    const mock = fixtures(Response.json(config), created());
    const result = await startBufferLink({
      ...keyFields,
      authConfigId: config.id,
      callbackOrigin: origin,
      fetcher: mock.fetcher,
    });
    assert.equal(result.status, "started");
    assert.deepEqual(mock.calls[1].body, {
      auth_config_id: config.id,
      user_id: userId,
      callback_url: canonical + "/api/buffer-return",
    });
  }
  for (const bad of [
    "",
    "not a URL",
    "//wrong.example",
    "http://workspace.example.org",
    "https://name:pass@workspace.example.org",
    "https://@workspace.example.org",
    "https://workspace.example.org/after",
    "https://workspace.example.org/other/../",
    "https://workspace.example.org?",
    "https://workspace.example.org?id=123",
    "https://workspace.example.org/#",
    "https://workspace.example.org/#account",
    " https://workspace.example.org",
  ]) {
    assert.equal(bufferCallbackOrigin(bad), undefined);
    const mock = fixtures();
    const result = await startBufferLink({
      ...keyFields,
      authConfigId: config.id,
      callbackOrigin: bad,
      fetcher: mock.fetcher,
    });
    assert.equal(result.status, "input");
    assert.equal(result.writeAttempted, undefined);
    assert.equal(mock.calls.length, 0);
  }
});

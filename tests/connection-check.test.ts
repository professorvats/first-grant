import assert from "node:assert/strict";
import { test } from "node:test";
import { seedGuides } from "../src/data/guides";
import {
  connectionStepFor,
  type ConnectionCheckResult,
} from "../src/lib/connection-check";
import { connectionCheckResponse, verifyConnectionAccount } from "../src/lib/composio-connection-check";
import type { Guide } from "../src/lib/types";

const origin = "https://firstgrant.dev";
const id = "saved-guide-fixture";
const url = origin + "/api/guides/" + id + "/connection-check";
const cred = {
  accountId: "ca_fixture-1",
  userId: "test.user@fixture.invalid",
  apiKey: "fixture-key-never-echo-this",
};
const token = "private-token-from-upstream";
const guide: Guide = {
  ...seedGuides[0],
  versionId: id,
  origin: "research",
  toolkitSlug: "buffer",
  steps: [{ ...seedGuides[0].steps[0], id: "authorize", owner: "Developer" }],
};
const account = {
  id: cred.accountId,
  toolkit: { slug: "buffer" },
  user_id: cred.userId,
  status: "ACTIVE",
  is_disabled: false,
  state: { authScheme: "OAUTH2", val: { access_token: token } },
  auth_config: { auth_scheme: "OAUTH2", is_disabled: false },
  params: { secret: cred.apiKey },
  status_reason: "provider reason with " + token,
};
const getGuide = async (v: string) => (v === id ? guide : null);
const makeRequest = (
  body = JSON.stringify(cred),
  extra: Record<string, string> = {},
  requestUrl = url,
) =>
  new Request(requestUrl, {
    method: "POST",
    headers: { origin, "Content-Type": "application/json", ...extra },
    body,
  });
const from =
  (payload: unknown): typeof fetch =>
  async () =>
    Response.json(payload);
const noFetch: typeof fetch = async () =>
  assert.fail("input must not cause a network read");
async function decode(response: Response): Promise<ConnectionCheckResult> {
  assert.match(response.headers.get("cache-control")!, /no-store/);
  const raw = await response.text();
  for (const secret of [...Object.values(cred), token])
    assert.equal(raw.includes(secret), false);
  const data = JSON.parse(raw);
  assert.deepEqual(Object.keys(data).sort(), [
    "checkedAt",
    "message",
    "status",
    "versionId",
  ]);
  assert.ok(Number.isFinite(Date.parse(data.checkedAt)));
  return data;
}

test("only a directory guide with a delegated OAuth test-user task exposes the check", () => {
  assert.equal(connectionStepFor(guide)?.id, "authorize");
  for (const rejected of [
    seedGuides[0],
    { ...guide, steps: [] },
    { ...guide, toolkitSlug: "unlisted" },
    { ...guide, toolkitSlug: undefined },
  ])
    assert.equal(connectionStepFor(rejected), undefined);
});

test("one fixed HTTPS GET verifies the selected owner, account, toolkit, OAuth and enabled status without leaking fields", async () => {
  let reads = 0;
  const res = await connectionCheckResponse(
    makeRequest(),
    id,
    getGuide,
    undefined,
    async (target, options) => {
      reads++;
      assert.equal(
        target,
        "https://backend.composio.dev/api/v3/connected_accounts/" +
          cred.accountId,
      );
      assert.equal(options?.method, "GET");
      assert.equal(options?.redirect, "manual");
      assert.equal(options?.cache, "no-store");
      assert.equal(options?.credentials, "omit");
      assert.equal(options?.referrerPolicy, "no-referrer");
      assert.ok(options?.signal);
      assert.equal(options?.body, undefined);
      const headers = new Headers(options?.headers);
      assert.deepEqual([...headers.keys()].sort(), ["accept", "x-api-key"]);
      assert.equal(headers.get("x-api-key"), cred.apiKey);
      assert.ok(
        !String(target).includes(cred.userId) &&
          !String(target).includes(cred.apiKey),
      );
      return Response.json(account);
    },
  );
  assert.equal(res.status, 200);
  const result = await decode(res);
  assert.equal(result.status, "verified");
  assert.equal(result.versionId, id);
  assert.equal(reads, 1);
});

test("disagreement, hidden owner, shared ACL and API-key/service auth never complete an OAuth task", async () => {
  for (const [patch, expected] of [
    [{ user_id: "wrong" }, "input"],
    [{ id: "ca_wrong" }, "input"],
    [{ toolkit: { slug: "gmail" } }, "input"],
    [
      {
        user_id: undefined,
        experimental: {
          acl_config_for_shared: { allowed_user_ids: [cred.userId] },
        },
      },
      "input",
    ],
    [{ user_id: cred.userId.toUpperCase() }, "input"],
    [{ is_disabled: true }, "input"],
    [{ auth_config: { auth_scheme: "OAUTH2", is_disabled: true } }, "input"],
    [{ is_disabled: undefined }, "retry"],
    [{ auth_config: { auth_scheme: "OAUTH2" } }, "retry"],
    [{ authScheme: "API_KEY" }, "retry"],
    [{ state: {}, auth_config: { is_disabled: false } }, "retry"],
    [
      {
        state: { authScheme: "API_KEY" },
        auth_config: { is_disabled: false, auth_scheme: "API_KEY" },
      },
      "input",
    ],
    [
      {
        state: { authScheme: "S2S_OAUTH2" },
        auth_config: { is_disabled: false, auth_scheme: "S2S_OAUTH2" },
      },
      "input",
    ],
    [
      {
        state: { authScheme: "OAUTH1" },
        auth_config: { is_disabled: false, auth_scheme: "OAUTH1" },
      },
      "input",
    ],
  ] as const) {
    const data = await decode(
      await connectionCheckResponse(
        makeRequest(),
        id,
        getGuide,
        undefined,
        from({ ...account, ...patch }),
      ),
    );
    assert.equal(data.status, expected);
  }
});

test("a connection started by the agent must match the auth config on its original link", async () => {
  const input = { ...cred, authConfigId: "ac_buffer_test" };
  for (const [id, expected] of [[input.authConfigId, "verified"], ["ac_unrelated", "input"], [undefined, "input"]]) {
    const result = await verifyConnectionAccount(guide, input, new AbortController().signal, from({
      ...account, auth_config: { ...account.auth_config, id },
    }));
    assert.equal(result.status, expected);
  }
});

test("incomplete consent is pending, while terminal account states require a developer action", async () => {
  for (const s of [
    "INITIALIZING",
    "INITIATED",
    "EXPIRED",
    "REVOKED",
    "FAILED",
    "INACTIVE",
    "UNKNOWN",
    42,
  ]) {
    const data = await decode(
      await connectionCheckResponse(
        makeRequest(),
        id,
        getGuide,
        undefined,
        from({ ...account, status: s }),
      ),
    );
    assert.equal(
      data.status,
      ["INITIALIZING", "INITIATED"].includes(String(s))
        ? "pending"
        : ["EXPIRED", "REVOKED", "FAILED", "INACTIVE"].includes(String(s))
          ? "input"
          : "retry",
    );
  }
  const legacy = { ...account, state: undefined };
  assert.equal(
    (
      await decode(
        await connectionCheckResponse(
          makeRequest(),
          id,
          getGuide,
          undefined,
          from(legacy),
        ),
      )
    ).status,
    "verified",
  );
});

test("origin, content, supported guide and bounded exact inputs are checked before forwarding the key", async () => {
  const wrongOrigin = makeRequest(undefined, {
    origin: "https://wrong.dev",
    "x-forwarded-host": "wrong.dev",
  });
  const noOrigin = makeRequest();
  noOrigin.headers.delete("origin");
  for (const request of [
    wrongOrigin,
    noOrigin,
    makeRequest(undefined, { "sec-fetch-site": "cross-site" }),
  ]) {
    const res = await connectionCheckResponse(
      request,
      id,
      getGuide,
      undefined,
      noFetch,
    );
    assert.equal(res.status, 403);
    assert.equal((await decode(res)).status, "input");
  }
  for (const request of [
    makeRequest(undefined, { "content-type": "text/plain" }),
    makeRequest(undefined, {}, url + "?accountId=invalid"),
    makeRequest("bad-json"),
    makeRequest(JSON.stringify({ ...cred, endpoint: "https://another.dev" })),
    makeRequest(JSON.stringify({ ...cred, accountId: "ca_../settings" })),
    makeRequest(JSON.stringify({ ...cred, apiKey: "a\r\nb" })),
    makeRequest(JSON.stringify({ ...cred, userId: "" })),
    makeRequest(JSON.stringify({ ...cred, apiKey: cred.accountId })),
    makeRequest("x".repeat(5100)),
    makeRequest(undefined, { "content-length": "5100" }),
  ]) {
    const res = await connectionCheckResponse(
      request,
      id,
      getGuide,
      undefined,
      noFetch,
    );
    assert.ok([400, 413].includes(res.status));
    assert.equal((await decode(res)).status, "input");
  }
  const missing = await connectionCheckResponse(
    makeRequest(),
    "missing",
    getGuide,
    undefined,
    noFetch,
  );
  assert.equal(missing.status, 404);
  const wrongGuide = await connectionCheckResponse(
    makeRequest(),
    id,
    async () => seedGuides[0],
    undefined,
    noFetch,
  );
  assert.equal((await decode(wrongGuide)).status, "input");
});

test("upstream errors, redirects, sensitive error strings, oversized data and timeouts produce only a safe result", async () => {
  for (const code of [301, 307, 400, 401, 403, 404, 429, 502]) {
    let calls = 0;
    const output = await connectionCheckResponse(
      makeRequest(),
      id,
      getGuide,
      undefined,
      async () => {
        calls++;
        return new Response(
          JSON.stringify({ error: token, apiKey: cred.apiKey }),
          { status: code, headers: { location: "https://wrong.dev/" + token } },
        );
      },
    );
    assert.equal(
      (await decode(output)).status,
      [400, 401, 403, 404].includes(code) ? "input" : "retry",
    );
    assert.equal(calls, 1);
  }
  for (const f of [
    async () => {
      throw new Error(cred.apiKey);
    },
    from({ ...account, data: "x".repeat(150000) }),
    async () => new Response("unexpected HTML mentioning " + token),
  ]) {
    assert.equal(
      (
        await decode(
          await connectionCheckResponse(
            makeRequest(),
            id,
            getGuide,
            undefined,
            f,
          ),
        )
      ).status,
      "retry",
    );
  }
  const controller = new AbortController();
  const request = new Request(makeRequest(), { signal: controller.signal });
  const check = connectionCheckResponse(
    request,
    id,
    getGuide,
    undefined,
    async () => {
      controller.abort();
      return Response.json(account);
    },
  );
  assert.equal((await decode(await check)).status, "retry");
});

test("same origin survives Next's loopback request URL and workerd's internal Host header", async () => {
  const route = "/api/guides/" + id + "/connection-check";
  const next = makeRequest(
    undefined,
    { origin: "http://127.0.0.1:3397", host: "127.0.0.1:3397" },
    "http://localhost:3397" + route,
  );
  const worker = makeRequest(
    undefined,
    { origin: "https://firstgrant.dev", host: "127.0.0.1:3397" },
    "https://firstgrant.dev" + route,
  );
  for (const request of [next, worker]) {
    const result = await decode(
      await connectionCheckResponse(
        request,
        id,
        getGuide,
        undefined,
        from(account),
      ),
    );
    assert.equal(result.status, "verified");
  }
});

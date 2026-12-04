import {
  connectionStepFor,
  type ConnectionCheckResult,
} from "./connection-check";
import { getDirectoryEntry } from "./directory-search";
import type { Guide } from "./types";
import { validGuideId } from "./workspace-location";

type Input = { accountId: string; userId: string; apiKey: string; authConfigId?: string };
type Outcome = Pick<ConnectionCheckResult, "status" | "message"> & { reason?: "terminal" | "key" };
const endpoint = "https://backend.composio.dev/api/v3/connected_accounts/";
const responseHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseInput(value: unknown): Input | undefined {
  const obj = record(value);
  if (Object.keys(obj).length !== 3) return;
  const { accountId, userId, apiKey } = obj;
  if (
    typeof accountId !== "string" ||
    !/^ca_[a-zA-Z0-9_-]{1,128}$/.test(accountId) ||
    typeof userId !== "string" ||
    !userId.trim() ||
    userId.length > 256 ||
    /[\u0000-\u001f\u007f]/.test(userId) ||
    typeof apiKey !== "string" ||
    !/^[\x21-\x7e]{1,512}$/.test(apiKey) ||
    apiKey === accountId
  )
    return;
  return { accountId, userId, apiKey };
}

export async function boundedJson(
  body: ReadableStream<Uint8Array> | null,
  limit: number,
  signal: AbortSignal,
): Promise<unknown> {
  signal.throwIfAborted();
  if (!body) throw new Error("Missing response body");
  const reader = body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > limit) throw new Error("Body too large");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}

// Use only these fields from the account document. Its state.val, params, ACL,
// alias and provider error details can contain sensitive data.
function inspectAccount(value: unknown, input: Input, guide: Guide): Outcome {
  const account = record(value);
  const auth = record(account.auth_config);
  const state = record(account.state);
  const unreadable: Outcome = {
    status: "retry",
    message:
      "Composio returned incomplete or inconsistent account details. The agent will recheck while this guide is open.",
  };
  if (
    typeof account.id !== "string" ||
    typeof record(account.toolkit).slug !== "string"
  )
    return unreadable;
  if (
    account.id !== input.accountId ||
    record(account.toolkit).slug !== guide.toolkitSlug
  )
    return {
      status: "input",
      message:
        "The connection does not match this guide’s toolkit and connected-account ID. Check the account you selected.",
    };
  if (input.authConfigId && auth.id !== input.authConfigId)
    return {
      status: "input",
      message: "Composio could not confirm the auth configuration used to start this Buffer connection.",
    };
  // user_id is optional and deprecated on this endpoint. A shared ACL can describe
  // access, but it cannot establish which app user owns the connection.
  if (typeof account.user_id !== "string" || !account.user_id)
    return {
      status: "input",
      message:
        "Composio omitted the account owner. Confirm ownership in your project before marking this task done.",
    };
  if (account.user_id !== input.userId)
    return {
      status: "input",
      message:
        "The connection belongs to a different test user. Use the connection created for your app’s test-user ID.",
    };
  if (account.is_disabled === true || auth.is_disabled === true)
    return {
      status: "input",
      message:
        "The connected account or its auth configuration is disabled. Check both in your Composio project.",
    };
  if (account.is_disabled !== false || auth.is_disabled !== false)
    return unreadable;

  // state.authScheme is the canonical field. Older v3 responses also identify
  // the method in auth_config.auth_scheme or the top-level authScheme alias.
  const schemes = [
    state.authScheme,
    auth.auth_scheme,
    account.authScheme,
  ].filter((s) => s !== undefined && s !== null);
  const scheme = schemes[0];
  if (typeof scheme !== "string" || schemes.some((s) => s !== scheme))
    return unreadable;
  if (
    (scheme !== "OAUTH2" && scheme !== "OAUTH1") ||
    !getDirectoryEntry(guide.toolkitSlug!)?.oauthMethods.includes(scheme)
  )
    return {
      status: "input",
      message:
        "This connection uses a different authentication method. Choose a supported user OAuth connection for this toolkit.",
    };
  switch (account.status) {
    case "ACTIVE":
      return {
        status: "verified",
        message:
          "Composio confirms an active, enabled OAuth connection for this toolkit and test user. You can now try the guide’s first API call.",
      };
    case "INITIALIZING":
    case "INITIATED":
      return {
        status: "pending",
        message:
          "The OAuth connection is still pending. Finish consent using your app’s Connect Link.",
      };
    case "EXPIRED":
    case "REVOKED":
    case "FAILED":
      return {
        status: "input",
        reason: "terminal",
        message:
          "The grant expired, was revoked, or failed. Reconnect the test user from your app and check the resulting account.",
      };
    case "INACTIVE":
      return {
        status: "input",
        message:
          "The connection is inactive. Check its status and auth configuration in your Composio project.",
      };
    default:
      return unreadable;
  }
}

export async function verifyConnectionAccount(
  guide: Guide,
  input: Input,
  signal: AbortSignal,
  fetcher: typeof fetch,
): Promise<Outcome> {
  // GET the single caller-selected account. Never follow redirects with a project
  // key and never read the body of an upstream error (it can echo caller data).
  const response = await fetcher(
    endpoint + encodeURIComponent(input.accountId),
    {
      method: "GET",
      headers: { Accept: "application/json", "x-api-key": input.apiKey },
      credentials: "omit",
      redirect: "manual",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal,
    },
  );
  if (response.status !== 200) {
    void response.body?.cancel().catch(() => {});
    if ([401, 403].includes(response.status))
      return {
        status: "input",
        reason: "key",
        message:
          "Composio could not authorize this read. Use a key with connected-account read access in the project that owns the connection.",
      };
    if ([400, 404, 422].includes(response.status))
      return {
        status: "input",
        message:
          "Composio could not find that connection in this project. Check the connected-account ID and the project key.",
      };
    return {
      status: "retry",
      message:
        "Composio could not complete the account lookup. The agent will recheck while this guide is open.",
    };
  }
  if (
    response.redirected ||
    !/^application\/json(?:\s*;|$)/i.test(
      response.headers.get("content-type") || "",
    )
  ) {
    void response.body?.cancel().catch(() => {});
    return {
      status: "retry",
      message:
        "Composio returned an unexpected response. The agent will recheck while this guide is open.",
    };
  }
  return inspectAccount(
    await boundedJson(response.body, 128 * 1024, signal),
    input,
    guide,
  );
}

export function sameOrigin(request: Request, publicOrigin?: string): boolean {
  const origin = request.headers.get("origin");
  const url = new URL(request.url);
  // Next can reconstruct a loopback URL while Host still names the browser's origin.
  const host = request.headers.get("host");
  return !!origin && request.headers.get("sec-fetch-site") !== "cross-site" && (
    origin === url.origin || origin === publicOrigin ||
    (!!host && origin === url.protocol + "//" + host)
  );
}

export async function connectionCheckResponse(
  request: Request,
  id: string,
  getGuide: (id: string) => Promise<Guide | null>,
  publicOrigin?: string,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const versionId = validGuideId(id) ? id : "";
  const reply = (outcome: Outcome, httpStatus = 200) =>
    Response.json(
      {
        versionId,
        ...outcome,
        checkedAt: new Date().toISOString(),
      } satisfies ConnectionCheckResult,
      { status: httpStatus, headers: responseHeaders },
    );
  const url = new URL(request.url);
  if (!sameOrigin(request, publicOrigin))
    return reply(
      {
        status: "input",
        message: "Start this check from the First Grant guide.",
      },
      403,
    );
  if (
    url.search ||
    !/^application\/json(?:\s*;|$)/i.test(
      request.headers.get("content-type") || "",
    )
  )
    return reply(
      {
        status: "input",
        message: "Submit the connection form from the guide.",
      },
      400,
    );
  if (Number(request.headers.get("content-length")) > 4096)
    return reply(
      {
        status: "input",
        message:
          "The connection form is too large. Check the three fields and try again.",
      },
      413,
    );
  const failure: Outcome = {
    status: "retry",
    message:
      "The connection check could not finish. The agent will recheck while this guide is open.",
  };
  try {
    const guide = versionId ? await getGuide(versionId) : null;
    if (!guide)
      return reply({ status: "input", message: "Guide not found." }, 404);
    if (!connectionStepFor(guide))
      return reply(
        {
          status: "input",
          message: "This guide has no supported Composio test-connection task.",
        },
        400,
      );
    let input: Input | undefined;
    try {
      input = parseInput(
        await boundedJson(
          request.body,
          4096,
          AbortSignal.any([request.signal, AbortSignal.timeout(3000)]),
        ),
      );
    } catch {
      /* Invalid JSON, oversized bodies and aborted reads share a redacted response. */
    }
    if (!input)
      return reply(
        {
          status: "input",
          message:
            "Enter the connected-account ID, exact test-user ID and project API key from your Composio project.",
        },
        400,
      );
    const result = await verifyConnectionAccount(
      guide,
      input,
      AbortSignal.any([request.signal, AbortSignal.timeout(7500)]),
      fetcher,
    );
    return reply({ status: result.status, message: result.message });
  } catch {
    return reply(failure, 503);
  }
}

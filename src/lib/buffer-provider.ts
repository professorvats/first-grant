import { boundedJson, record } from "./composio-connection-check";

type Config = { id: string; name: string };
type Problem =
  | { status: "input" | "retry"; message: string; writeAttempted?: true }
  | { status: "uncertain"; message: string };
type Choices = { status: "choose"; configs: Config[]; message: string };
export type BufferLinkResult =
  | {
      status: "started";
      accountId: string;
      authConfigId: string;
      redirectUrl: string;
      expiresAt: string;
    }
  | Choices
  | Problem;

type StartOptions = {
  apiKey: string;
  userId: string;
  authConfigId?: string;
  /** The deployment’s canonical origin, supplied by server configuration. */
  callbackOrigin?: string;
  signal: AbortSignal;
  fetcher?: typeof fetch;
};
type ConfigResult = { status: "selected"; config: Config } | Choices | Problem;
const base = "https://backend.composio.dev/api/v3/";
const configIdPattern = /^ac_[a-zA-Z0-9_-]{1,128}$/;
const noConfig: Problem = {
  status: "input",
  message:
    "Create or enable a custom Buffer OAuth 2.0 auth config in this Composio project, then start the connection.",
};
const lookupFailed: Problem = {
  status: "retry",
  message:
    "Composio could not confirm the available Buffer auth configs. No connection was started.",
};
const uncertain: Problem = {
  status: "uncertain",
  message:
    "Composio may have created a connection. Check Connected Accounts in your project before starting another one.",
};

function cancel(response: Response) {
  void response.body?.cancel().catch(() => {});
}

// Control both the host and the path at every call site. The response can contain
// OAuth credentials and provider details, so upstream bodies never become errors.
async function readJson(
  response: Response,
  limit: number,
  signal: AbortSignal,
) {
  if (
    response.redirected ||
    !/^application\/json(?:\s*;|$)/i.test(
      response.headers.get("content-type") || "",
    )
  ) {
    cancel(response);
    throw new Error("Unexpected Composio response");
  }
  return record(await boundedJson(response.body, limit, signal));
}

function eligibleConfig(
  raw: unknown,
  apiKey: string,
  userId: string,
): Config | "excluded" | "unknown" {
  const value = record(raw);
  const slug = record(value.toolkit).slug;
  if (
    (typeof slug === "string" && slug !== "buffer") ||
    value.status === "DISABLED" ||
    value.is_composio_managed === true ||
    (typeof value.auth_scheme === "string" && value.auth_scheme !== "OAUTH2")
  )
    return "excluded";
  if (
    slug !== "buffer" ||
    value.status !== "ENABLED" ||
    value.is_composio_managed !== false ||
    value.auth_scheme !== "OAUTH2" ||
    typeof value.id !== "string" ||
    !configIdPattern.test(value.id) ||
    value.id === apiKey
  )
    return "unknown";
  // Names are user-defined and rendered only for this key's project. Strip
  // control characters and never return the key or test identity in a label.
  const label =
    typeof value.name === "string"
      ? value.name
          .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ")
          .trim()
      : "";
  const name =
    label && !label.includes(apiKey) && !label.includes(userId)
      ? label.slice(0, 100)
      : "Buffer OAuth configuration";
  return { id: value.id, name };
}

function readProblem(status: number): Problem {
  if (status === 401 || status === 403)
    return {
      status: "input",
      message:
        "Use a key that can read auth configs in the Composio project where you configured Buffer.",
    };
  if (status === 404)
    return {
      status: "input",
      message:
        "Composio could not find the auth config in this project. Check the project key and selected config.",
    };
  return lookupFailed;
}

async function selectConfig(
  options: StartOptions,
  request: (url: URL) => Promise<Response>,
  signal: AbortSignal,
): Promise<ConfigResult> {
  const { apiKey, userId, authConfigId } = options;
  if (authConfigId !== undefined) {
    const response = await request(
      new URL("auth_configs/" + authConfigId, base),
    );
    if (response.status !== 200) {
      cancel(response);
      return readProblem(response.status);
    }
    const data = await readJson(response, 192 * 1024, signal);
    const config = eligibleConfig(data, apiKey, userId);
    if (config === "excluded") return noConfig;
    if (config === "unknown" || config.id !== authConfigId) return lookupFailed;
    return { status: "selected", config };
  }

  const url = new URL("auth_configs", base);
  url.search = new URLSearchParams({
    toolkit_slug: "buffer",
    is_composio_managed: "false",
    show_disabled: "false",
    limit: "50",
  }).toString();
  const found = new Map<string, Config>();
  const cursors = new Set<string>();
  let incomplete = false;
  for (let page = 1; page <= 5; page++) {
    const response = await request(url);
    if (response.status !== 200) {
      cancel(response);
      return readProblem(response.status);
    }
    const result = await readJson(response, 1_000_000, signal);
    if (!Array.isArray(result.items) || result.items.length > 50)
      return lookupFailed;
    for (const item of result.items) {
      const config = eligibleConfig(item, apiKey, userId);
      if (config === "unknown") incomplete = true;
      else if (config !== "excluded") found.set(config.id, config);
    }
    const next = result.next_cursor;
    if (next === undefined || next === null || next === "") {
      // When pagination metadata identifies more pages, a missing cursor does
      // not prove that one visible config is unique.
      if (
        typeof result.current_page === "number" &&
        typeof result.total_pages === "number" &&
        result.current_page < result.total_pages
      )
        return lookupFailed;
      if (!incomplete && found.size === 1)
        return { status: "selected", config: [...found.values()][0] };
      break;
    }
    if (
      typeof next !== "string" ||
      !/^[A-Za-z0-9+/_=-]{1,1024}$/.test(next) ||
      next.includes(apiKey) ||
      cursors.has(next)
    )
      return lookupFailed;
    cursors.add(next);
    url.searchParams.set("cursor", next);
    if (page === 5) incomplete = true;
  }
  if (!found.size) return incomplete ? lookupFailed : noConfig;
  return {
    status: "choose",
    configs: [...found.values()].sort(
      (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    ),
    message: incomplete
      ? "Choose a verified Buffer OAuth config. Composio’s full list could not be confirmed."
      : "Choose the Buffer OAuth config for this test.",
  };
}

function officialLink(value: unknown): string | undefined {
  if (
    typeof value !== "string" ||
    !/^https:\/\/connect\.composio\.dev\/link\/[A-Za-z0-9_-]{1,512}$/.test(
      value,
    )
  )
    return;
  return value;
}

export function bufferCallbackOrigin(
  value: string | undefined,
): string | undefined {
  if (typeof value !== "string" || !URL.canParse(value)) return;
  const url = new URL(value);
  if (
    url.protocol === "https:" &&
    (value === url.origin || value === url.origin + "/")
  )
    return url.origin;
}

export async function startBufferLink(
  options: StartOptions,
): Promise<BufferLinkResult> {
  const { apiKey, authConfigId, userId, signal, fetcher = fetch } = options;
  if (
    typeof apiKey !== "string" ||
    !/^[\x21-\x7e]{1,512}$/.test(apiKey) ||
    typeof userId !== "string" ||
    !userId.trim() ||
    userId.length > 256 ||
    /[\u0000-\u001f\u007f]/.test(userId) ||
    userId === apiKey ||
    (authConfigId !== undefined &&
      (!configIdPattern.test(authConfigId) || authConfigId === apiKey))
  ) {
    return {
      status: "input",
      message:
        "Check the project key and Buffer auth config before starting the connection.",
    };
  }
  const callbackOrigin = bufferCallbackOrigin(options.callbackOrigin);
  if (options.callbackOrigin !== undefined && !callbackOrigin) {
    return {
      status: "input",
      message:
        "This deployment’s return address is invalid. Check its configured HTTPS origin before starting a connection.",
    };
  }
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
  const defaults: RequestInit = {
    cache: "no-store",
    credentials: "omit",
    redirect: "manual",
    referrerPolicy: "no-referrer",
    signal: deadline,
  };
  const headers = { Accept: "application/json", "x-api-key": apiKey };
  let attempted = false;
  try {
    deadline.throwIfAborted();
    const selection = await selectConfig(
      options,
      (url) => fetcher(url.href, { ...defaults, method: "GET", headers }),
      deadline,
    );
    if (selection.status !== "selected") return selection;
    deadline.throwIfAborted();
    attempted = true;
    const response = await fetcher(base + "connected_accounts/link", {
      ...defaults,
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        auth_config_id: selection.config.id,
        user_id: userId,
        ...(callbackOrigin
          ? { callback_url: callbackOrigin + "/api/buffer-return" }
          : {}),
      }),
    });
    if (response.status !== 201) {
      cancel(response);
      if ([400, 401, 403, 404, 422].includes(response.status))
        return {
          status: "input",
          writeAttempted: true,
          message:
            response.status === 401 || response.status === 403
              ? "Composio rejected link creation. Use a project key with permission to create connected-account links."
              : "Composio rejected the link request. Check that the Buffer OAuth config is enabled and has its required credentials.",
        };
      if (response.status === 429)
        return {
          status: "retry",
          writeAttempted: true,
          message:
            "Composio rate-limited link creation. Wait before starting another attempt.",
        };
      return uncertain;
    }
    const data = await readJson(response, 32 * 1024, deadline);
    const redirectUrl = officialLink(data.redirect_url);
    if (
      !redirectUrl ||
      typeof data.connected_account_id !== "string" ||
      !/^ca_[a-zA-Z0-9_-]{1,128}$/.test(data.connected_account_id) ||
      typeof data.expires_at !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
        data.expires_at,
      )
    )
      return uncertain;
    const expires = Date.parse(data.expires_at);
    if (
      !Number.isFinite(expires) ||
      expires <= Date.now() ||
      redirectUrl.includes(apiKey) ||
      data.connected_account_id === apiKey
    )
      return uncertain;
    return {
      status: "started",
      accountId: data.connected_account_id,
      authConfigId: selection.config.id,
      redirectUrl,
      expiresAt: new Date(expires).toISOString(),
    };
  } catch {
    return attempted ? uncertain : lookupFailed;
  }
}

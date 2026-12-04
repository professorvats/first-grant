import { bufferAttemptKeys, type AttemptKeys } from "./buffer-attempt-crypto";
import type { AttemptRow, BufferAttemptStore } from "./buffer-attempt-store";
import { bufferCallbackOrigin, startBufferLink } from "./buffer-provider";
import { boundedJson, record, sameOrigin, verifyConnectionAccount } from "./composio-connection-check";
import { connectionStepFor, type ConnectionCheckResult } from "./connection-check";
import type { Guide } from "./types";
import { validGuideId } from "./workspace-location";

type Mode = "personal" | "hosted";
type Problem = {
  status: "input" | "project" | "retry" | "uncertain";
  message: string;
  reason?: "key" | "terminal" | "expired";
};
type Choices = {status: "choose"; message: string; configs: {id: string; name: string}[]};
type Started = {status: "started"; message: string; redirectUrl: string; ticket: string; expiresAt: string};
type StartResult = (Problem | Choices | Started) & {mode?: Mode};
type Saved = {
  versionId: string; mode: Mode; authConfigId: string; userId: string; accountId: string;
  redirectUrl: string; expiresAt: string;
};
type Context = {
  getGuide: (id: string) => Promise<Guide | null>;
  store: BufferAttemptStore;
  publicOrigin?: string;
  hostedKey?: string;
  hostedConfig?: string;
  now?: () => number;
  fetcher?: typeof fetch;
};
type Project = {mode: Mode; apiKey: string; authConfigId?: string};
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const validKey = (key: unknown): key is string => typeof key === "string" && /^[\x21-\x7e]{1,512}$/.test(key);
const validConfig = (id: unknown): id is string => typeof id === "string" && /^ac_[a-zA-Z0-9_-]{1,128}$/.test(id);
const ticketPattern = /^([hp])\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/;
export const hostedDailyLimit = 8;
const validity = 30 * 60 * 1000;
const expired = {status: "input", reason: "expired", message: "This connection attempt expired. Start a new connection to get a fresh consent link."} as const;
const privateTicket = {status: "input", reason: "key", message: "Use the original project key and connection ticket for this guide."} as const;
const uncertain = {status: "uncertain", message: "Composio may have created this connection. This attempt cannot create a second link. Check Connected Accounts in the project before starting a new attempt."} as const;
const hostedUncertain = { ...uncertain, message: "The demo project may have created a connection, but First Grant could not confirm the link. This attempt will not create another. You can continue in your own Composio project."};
const again = {status: "retry", message: "First Grant could not finish this request. Retry the same attempt."} as const;

function project(body: Record<string, unknown>, ctx: Context, ticketMode?: Mode): Project | Problem {
  if (body.apiKey !== undefined) {
    if (!validKey(body.apiKey) || ticketMode === "hosted" || body.apiKey === ctx.hostedKey) return privateTicket;
    return {mode: "personal", apiKey: body.apiKey, authConfigId: body.authConfigId as string | undefined};
  }
  if (ticketMode === "personal") return privateTicket;
  if (body.authConfigId !== undefined)
    return {status: "input", message: "Provide your project key to use a specific Buffer configuration."};
  if (validKey(ctx.hostedKey) && validConfig(ctx.hostedConfig))
    return {mode: "hosted", apiKey: ctx.hostedKey, authConfigId: ctx.hostedConfig};
  return ticketMode ? {status: "retry", message: "The demo project is unavailable. Try checking this connection again later."} :
    {status: "project", message: "Enter your Composio project key to find its Buffer OAuth configuration."};
}

async function restore(
  row: AttemptRow, key: string, keys: AttemptKeys, versionId: string, credentials: Project, now: number,
): Promise<StartResult> {
  if (row.outcome === null && now - Date.parse(row.claimed_at) < 20_000)
    return {status: "retry", message: "This attempt is already starting. Retry the same attempt in a moment."};
  const ambiguous = credentials.mode === "hosted" ? hostedUncertain : uncertain;
  if (!row.outcome || row.outcome === "uncertain") return ambiguous;
  const saved = await keys.open<Saved | Problem>(key, row.outcome);
  if ("status" in saved) return saved;
  if (saved.mode !== credentials.mode || saved.versionId !== versionId ||
      (credentials.authConfigId && saved.authConfigId !== credentials.authConfigId))
    return {status: "input", message: "This attempt belongs to another configuration. Start a new attempt to use a different configuration."};
  if (Date.parse(saved.expiresAt) <= now) return expired;
  return {
    status: "started", message: "Open the consent link to connect this test user to Buffer.",
    redirectUrl: saved.redirectUrl, expiresAt: saved.expiresAt, ticket: await keys.ticket(saved.mode, key, row.outcome),
  };
}

async function start(
  ctx: Context, guide: Guide, credentials: Project, attemptId: string, signal: AbortSignal,
): Promise<StartResult> {
  const {mode, apiKey, authConfigId} = credentials;
  const keys = await bufferAttemptKeys(apiKey);
  const key = await keys.identity(mode, guide.versionId, attemptId);
  const now = ctx.now ?? Date.now;
  const previous = await ctx.store.get(key);
  if (previous) return restore(previous, key, keys, guide.versionId, credentials, now());
  const token = crypto.randomUUID();
  const claimedAt = new Date(now()).toISOString();
  const limit = mode === "hosted" ? hostedDailyLimit : 1;
  let acquired = false;
  for (let i = 0; i < limit; i++) {
    const slot = mode === "hosted" ? claimedAt.slice(0, 10) + "/" + i : null;
    acquired = await ctx.store.claim(key, token, claimedAt, slot);
    if (acquired) break;
    const existing = await ctx.store.get(key);
    if (existing) return restore(existing, key, keys, guide.versionId, credentials, now());
  }
  if (!acquired) return mode === "personal" ? again : {
    status: "project", message: "The demo project reached its daily connection limit. Enter your own project key or try again after 00:00 UTC.",
  };

  const userId = "first-grant-buffer-" + crypto.randomUUID();
  const ambiguous = mode === "hosted" ? hostedUncertain : uncertain;
  try {
    const result = await startBufferLink({
      apiKey, authConfigId, userId, signal, fetcher: ctx.fetcher,
      callbackOrigin: bufferCallbackOrigin(ctx.publicOrigin),
    });
    if (result.status === "choose" || ((result.status === "input" || result.status === "retry") && !result.writeAttempted)) {
      await ctx.store.release(key, token);
      if (mode === "hosted")
        return {status: "project", message: "The demo project’s Buffer configuration is unavailable. Enter your own Composio project key to continue."};
      if (result.status === "choose") return result;
      return {status: result.status, message: result.message};
    }

    if (result.status === "uncertain") {
      await ctx.store.finish(key, token, "uncertain");
      return ambiguous;
    }
    if (result.status !== "started") {
      // A definitive rejection is safe to explain. Keep this attempt spent so a
      // later network replay cannot silently create a connection after a fix.
      const rejected: Problem = {
        status: "input", reason: "terminal",
        message: mode === "personal" ? result.message + " Use a new attempt when ready." :
          "Composio declined the demo project’s link request. Try again later or use your own project.",
      };
      await ctx.store.finish(key, token, await keys.seal(key, rejected));
      return rejected;
    }

    // The provider helper verifies origin, link format, account ID and provider
    // expiry. Limit our own receipt to the shorter of that lifetime and 30 min.
    const expiresAt = new Date(Math.min(Date.parse(result.expiresAt), now() + validity)).toISOString();
    const saved: Saved = {versionId: guide.versionId, mode, authConfigId: result.authConfigId, userId,
      accountId: result.accountId, redirectUrl: result.redirectUrl, expiresAt};
    const outcome = await keys.seal(key, saved);
    await ctx.store.finish(key, token, outcome);
    return restore({claimed_at: claimedAt, outcome}, key, keys, guide.versionId, credentials, now());
  } catch {
    // If the DB or runtime failed after claiming, leave a durable tombstone.
    // No ambiguous exception is allowed to release another provider write.
    try { await ctx.store.finish(key, token, "uncertain"); } catch { /* The original claim still prevents recreation. */ }
    return ambiguous;
  }
}

async function check(
  ctx: Context, guide: Guide, credentials: Project, match: RegExpMatchArray, signal: AbortSignal,
): Promise<Pick<ConnectionCheckResult, "status" | "message"> & {reason?: "key" | "terminal" | "expired"}> {
  const [, , key, proof] = match;
  const keys = await bufferAttemptKeys(credentials.apiKey);
  const row = await ctx.store.get(key);
  if (!row?.outcome || row.outcome === "uncertain" || !await keys.matches(key, row.outcome, proof)) return privateTicket;
  const saved = await keys.open<Saved>(key, row.outcome);
  if (saved.mode !== credentials.mode || saved.versionId !== guide.versionId ||
      (credentials.mode === "hosted" && saved.authConfigId !== credentials.authConfigId))
    return privateTicket;
  if (Date.parse(saved.expiresAt) <= (ctx.now ?? Date.now)()) return expired;
  return verifyConnectionAccount(guide, {
    apiKey: credentials.apiKey, userId: saved.userId, accountId: saved.accountId, authConfigId: saved.authConfigId,
  }, signal, ctx.fetcher ?? fetch);
}

export async function bufferConnectionResponse(request: Request, id: string, ctx: Context) {
  const versionId = validGuideId(id) ? id : "";
  let checking = false;
  const reply = (value: {status: string; message: string}, httpStatus = 200) => Response.json({
    versionId, ...value, ...(checking ? {checkedAt: new Date((ctx.now ?? Date.now)()).toISOString()} : {}),
  }, {status: httpStatus, headers: {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"}});
  const invalid = () => reply({status: "input", message: "Submit the Buffer connection form from this guide."}, 400);
  if (request.method !== "POST" || !sameOrigin(request, ctx.publicOrigin))
    return reply({status: "input", message: "Start this connection from the First Grant guide."}, 403);
  if (new URL(request.url).search || !/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) return invalid();
  if (Number(request.headers.get("content-length")) > 4096)
    return reply({status: "input", message: "The connection request is too large."}, 413);
  let body: Record<string, unknown>;
  try {
    body = record(await boundedJson(request.body, 4096, AbortSignal.any([request.signal, AbortSignal.timeout(3000)])));
  } catch { return invalid(); }
  checking = body.action === "check";
  if (!checking && body.action !== "start") return invalid();
  const allowed = checking ? ["action","ticket","apiKey"] : ["action","attemptId","apiKey","authConfigId"];
  if (Object.keys(body).some(field => !allowed.includes(field)) ||
      (body.authConfigId !== undefined && !validConfig(body.authConfigId)) ||
      (!checking && (typeof body.attemptId !== "string" || !uuid.test(body.attemptId)))) return invalid();
  const ticket = checking && typeof body.ticket === "string" ? body.ticket.match(ticketPattern) : null;
  if (checking && !ticket) return reply(privateTicket, 400);
  try {
    const guide = versionId && await ctx.getGuide(versionId);
    if (!guide) return reply({status: "input", message: "Guide not found."}, 404);
    if (guide.toolkitSlug !== "buffer" || !connectionStepFor(guide))
      return reply({status: "input", message: "This guide has no supported Buffer test-connection task."}, 400);
    const credentials = project(body, ctx, ticket ? (ticket[1] === "h" ? "hosted" : "personal") : undefined);
    if ("status" in credentials) return reply(credentials);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]);
    if (ticket) return reply(await check(ctx, guide, credentials, ticket, signal));
    return reply({...await start(ctx, guide, credentials, body.attemptId as string, signal), mode: credentials.mode} as StartResult);
  } catch { return reply(checking ? {status: "retry", message: "The connection check could not finish. Try checking again."} : again, 503); }
}

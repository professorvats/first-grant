"use client";

import {
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { Cable, Check, ChevronDown, LoaderCircle } from "lucide-react";
import {
  BufferAttempt,
  checkBufferTicket,
  idleBuffer,
} from "@/lib/buffer-attempt";
import { connectionStepFor } from "@/lib/connection-check";
import {
  ConnectionWatchController,
  idleConnectionWatch,
  isConnectionCheckResult,
  type WatchEnvironment,
} from "@/lib/connection-watch";
import type { Guide } from "@/lib/types";
import { Button } from "./ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./ui/collapsible";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import styles from "./ConnectionWatch.module.css";

function browserChecks(versionId: string): WatchEnvironment {
  const key = "first-grant:connection-proof:" + versionId;
  // Only the date of a successful read belongs in this tab's history.
  let fallback: string | null = null;
  return {
    now: Date.now,
    visible: () => document.visibilityState !== "hidden",
    later: (callback, delay) => window.setTimeout(callback, delay),
    clear: (timer) => window.clearTimeout(timer),
    readReceipt() {
      try {
        return sessionStorage.getItem(key) ?? fallback;
      } catch {
        return fallback;
      }
    },
    writeReceipt(at) {
      fallback = at;
      try {
        if (at) sessionStorage.setItem(key, at);
        else sessionStorage.removeItem(key);
      } catch {
        /* This visit still holds the checked timestamp in memory. */
      }
    },
    checkTicket: (values, signal) =>
      checkBufferTicket(versionId, values.ticket, values.apiKey, signal),
    async check(values, signal) {
      const response = await fetch(
        "/api/guides/" + encodeURIComponent(versionId) + "/connection-check",
        {
          method: "POST",
          credentials: "same-origin",
          redirect: "error",
          cache: "no-store",
          referrerPolicy: "no-referrer",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
          signal,
        },
      );
      const result: unknown = await response.json();
      if (
        !isConnectionCheckResult(result, versionId) ||
        (!response.ok && result.status === "verified")
      ) {
        throw new Error("The check returned an unexpected response.");
      }
      return result;
    },
  };
}

const forServer = () => idleConnectionWatch;
const bufferServer = () => idleBuffer;
const noSubscribe = () => () => {};

export function useConnectionWatch(guide: Guide, armed: boolean) {
  const supported = !!connectionStepFor(guide);
  const controller = useMemo(
    () =>
      new ConnectionWatchController(
        guide.versionId,
        browserChecks(guide.versionId),
      ),
    [guide.versionId],
  );
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.snapshot,
    forServer,
  );

  const buffer = useMemo(
    () =>
      supported && guide.toolkitSlug === "buffer"
        ? new BufferAttempt(guide.versionId, controller)
        : null,
    [supported, guide.toolkitSlug, guide.versionId, controller],
  );
  const bufferUi = useSyncExternalStore(
    buffer?.subscribe ?? noSubscribe,
    buffer?.snapshot ?? bufferServer,
    bufferServer,
  );
  useEffect(() => {
    if (!supported) return;
    controller.setArmed(armed);
    buffer?.setArmed(armed);
  }, [armed, controller, supported, buffer]);
  useEffect(() => {
    if (!supported) return;
    const stop = () => {
      controller.pause();
      buffer?.suspend();
    };
    window.addEventListener("focus", controller.wake);
    document.addEventListener("visibilitychange", controller.wake);
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("focus", controller.wake);
      document.removeEventListener("visibilitychange", controller.wake);
      window.removeEventListener("pagehide", stop);
      controller.setArmed(false);
      buffer?.suspend();
    };
  }, [controller, supported, buffer]);
  useEffect(() => {
    if (!armed || !buffer) return;
    const restore = () => {
      controller.setArmed(true);
      buffer.setArmed(true);
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [armed, buffer, controller]);
  useEffect(() => {
    if (
      !armed ||
      !buffer ||
      bufferUi.stage !== "consent" ||
      !state.watching ||
      typeof BroadcastChannel === "undefined"
    )
      return;
    let channel: BroadcastChannel;
    try {
      channel = new BroadcastChannel("first-grant:buffer-return");
    } catch {
      return;
    }
    channel.onmessage = (event) => {
      if (event.data === "recheck") controller.wake();
    };
    return () => channel.close();
  }, [armed, buffer, bufferUi.stage, state.watching, controller]);
  useEffect(() => {
    buffer?.observe(state);
  }, [buffer, state]);
  return {
    ...state,
    armed,
    supported,
    stepId: supported ? ("authorize" as const) : undefined,
    verified: state.phase === "verified",
    buffer,
    bufferUi,
    start: (values: Parameters<typeof controller.start>[0]) => {
      buffer?.useManual();
      controller.start(values);
    },
    pause: controller.pause,
    reset: controller.reset,
  };
}

export type ConnectionWatchState = ReturnType<typeof useConnectionWatch>;

export function ConnectionWatch({ watch }: { watch: ConnectionWatchState }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!watch.supported) return null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const accountId = String(data.get("accountId") ?? "");
    const userId = String(data.get("userId") ?? "");
    const apiKey = String(data.get("apiKey") ?? "");
    form.reset();
    watch.start({ accountId, userId, apiKey });
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={styles.watch}
      data-connection-watch
    >
      <div className={styles.top}>
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={styles.trigger}
            aria-label="Verify a test connection"
          >
            <Cable aria-hidden="true" /> Verify a test connection{" "}
            <ChevronDown className={styles.chevron} aria-hidden="true" />
          </Button>
        </CollapsibleTrigger>
        {watch.verified ? (
          <span className={styles.tag}>
            <Check /> Verified
          </span>
        ) : watch.watching ? (
          <span className={styles.tag}>
            <LoaderCircle className="motion-safe:animate-spin" /> Watching
          </span>
        ) : null}
      </div>
      <CollapsibleContent className={styles.content}>
        {watch.message && (
          <div role="status" className={styles.status}>
            <p>{watch.message}</p>
            {watch.verified && watch.checkedAt && (
              <time dateTime={watch.checkedAt}>
                Verified{" "}
                {new Date(watch.checkedAt).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </time>
            )}
          </div>
        )}
        {watch.verified ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={watch.reset}
          >
            Check another connection
          </Button>
        ) : watch.watching ? (
          <>
            <p className={styles.hint}>
              {watch.bufferUi.stage === "consent"
                ? "Checking automatically while you sign in, until the sign-in link expires."
                : "Checking automatically for up to five minutes. Returning to this tab checks again."}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={watch.pause}
            >
              Stop checking
            </Button>
          </>
        ) : watch.armed ? (
          <form onSubmit={submit} autoComplete="off" className={styles.form}>
            <p className={styles.hint}>
              First Grant sends these details to its verifier for a read-only
              check with Composio. The project key stays in memory during the
              check. Only the verification time is saved in this tab.
            </p>
            <div className={styles.fields}>
              <div>
                <Label htmlFor={id + "-user"}>Intended test user ID</Label>
                <Input
                  id={id + "-user"}
                  name="userId"
                  required
                  maxLength={256}
                  spellCheck={false}
                  autoCapitalize="none"
                  placeholder="User ID from your app"
                />
              </div>
              <div>
                <Label htmlFor={id + "-account"}>Connected account ID</Label>
                <Input
                  id={id + "-account"}
                  name="accountId"
                  required
                  maxLength={131}
                  spellCheck={false}
                  autoCapitalize="none"
                  placeholder="ca_…"
                />
              </div>
              <div>
                <Label htmlFor={id + "-key"}>Composio project API key</Label>
                <Input
                  id={id + "-key"}
                  name="apiKey"
                  type="password"
                  required
                  maxLength={512}
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="none"
                />
              </div>
            </div>
            <Button type="submit" size="sm" variant="outline">
              Check connection
            </Button>
          </form>
        ) : (
          <p className={styles.hint}>
            Start the guide’s setup check to verify a connection.
          </p>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

import {
  ConnectionWatchController,
  type ConnectionWatchSnapshot,
} from "./connection-watch";

export type BufferStage =
  | "idle"
  | "starting"
  | "project"
  | "choose"
  | "consent"
  | "resume"
  | "retry"
  | "input"
  | "uncertain"
  | "expired"
  | "manual";
export interface BufferUi {
  stage: BufferStage;
  message: string;
  configs?: { id: string; name: string }[];
  href?: string;
}
interface Attempt {
  id: string;
  stage: "project" | "retry" | "input" | "uncertain" | "started" | "expired";
  ticket?: string;
  href?: string;
  mode?: "hosted" | "personal";
  expiresAt?: string;
}
export const idleBuffer: BufferUi = { stage: "idle", message: "" };
const projectMessage =
  "Use your Composio project to create a Buffer test connection. Your project key stays in memory.";
const resumeMessage =
  "Enter the same project’s key to keep checking your existing connection.";
const uncertainMessage =
  "The request may have reached Composio. Recover this attempt before starting another connection.";

export function validBufferLink(value: unknown): value is string {
  if (typeof value !== "string" || !URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.origin === "https://connect.composio.dev" &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    /^\/link\/[A-Za-z0-9_-]+$/.test(url.pathname)
  );
}

function isStarted(value: Attempt) {
  return (
    value.stage === "started" &&
    typeof value.ticket === "string" &&
    !!value.ticket &&
    validBufferLink(value.href) &&
    (value.mode === "personal" || value.mode === "hosted") &&
    typeof value.expiresAt === "string" &&
    Number.isFinite(Date.parse(value.expiresAt))
  );
}

async function post(versionId: string, body: object, signal: AbortSignal) {
  const response = await fetch(
    "/api/guides/" + encodeURIComponent(versionId) + "/buffer-connection",
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    },
  );
  const result = await response.json();
  if (
    !result ||
    result.versionId !== versionId ||
    typeof result.message !== "string" ||
    (!response.ok &&
      (result.status === "started" || result.status === "verified"))
  ) {
    throw new Error("Unexpected connection response.");
  }
  return result;
}

export function checkBufferTicket(
  versionId: string,
  ticket: string,
  apiKey: string,
  signal: AbortSignal,
) {
  return post(
    versionId,
    { action: "check", ticket, ...(apiKey && { apiKey }) },
    signal,
  );
}

/** Start is only invoked by an explicit control. Restore can only poll an existing ticket. */
export class BufferAttempt {
  private ui: BufferUi = idleBuffer;
  private listeners = new Set<() => void>();
  private record: Attempt | null = null;
  private loaded = false;
  private armed = false;
  private active?: AbortController;
  private key = "";
  private readonly storageKey: string;
  constructor(
    private version: string,
    private watch: ConnectionWatchController,
  ) {
    this.storageKey = "first-grant:buffer-attempt:" + version;
  }
  snapshot = () => this.ui;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  private show(next: BufferUi) {
    this.ui = next;
    this.listeners.forEach((fn) => fn());
  }

  private save(record: Attempt | null) {
    this.record = record;
    try {
      if (record)
        sessionStorage.setItem(this.storageKey, JSON.stringify(record));
      else sessionStorage.removeItem(this.storageKey);
    } catch {
      /* This visit can still continue in memory. */
    }
  }

  private load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = sessionStorage.getItem(this.storageKey);
      const item = raw && JSON.parse(raw);
      if (
        item &&
        typeof item.id === "string" &&
        /^[\da-f-]{36}$/i.test(item.id) &&
        [
          "project",
          "input",
          "retry",
          "uncertain",
          "started",
          "expired",
        ].includes(item.stage)
      ) {
        this.record =
          item.stage === "started" && !isStarted(item)
            ? { id: item.id, stage: "uncertain" }
            : item;
      }
    } catch {
      /* No durable session is required to start a new attempt. */
    }
  }

  setArmed(armed: boolean) {
    this.armed = armed;
    this.load();
    if (!armed) {
      this.suspend();
      return;
    }
    if (this.watch.snapshot().phase === "verified") {
      this.finished();
      return;
    }
    if (this.ui.stage === "idle" && this.record) this.restore();
  }
  private restore() {
    const item = this.record;
    if (!item) return;
    if (item.stage === "started") {
      this.resume();
      return;
    }
    this.show({
      stage: item.stage,
      message:
        item.stage === "expired"
          ? "The previous connection can no longer be used. Start a new test connection when you are ready."
          : item.stage === "project"
            ? projectMessage
            : item.stage === "uncertain"
              ? uncertainMessage
              : "Continue this attempt using its existing project configuration.",
    });
  }
  private resume(apiKey = "") {
    const item = this.record;
    if (!item || !isStarted(item)) return;
    if (Date.parse(item.expiresAt!) <= Date.now()) {
      this.show({
        stage: "expired",
        message:
          "The sign-in link has expired. Start a new test connection when you are ready.",
      });
      return;
    }
    if (item.mode === "personal" && !apiKey) {
      this.show({ stage: "resume", message: resumeMessage });
      return;
    }
    this.show({
      stage: "consent",
      href: item.href,
      message:
        item.mode === "hosted"
          ? "Sign in in a new tab. The demo Composio project will own this Buffer test connection."
          : "Sign in in a new tab. Your Composio project will own this Buffer test connection.",
    });
    this.watch.startTicket(
      { ticket: item.ticket!, apiKey },
      Date.parse(item.expiresAt!),
    );
  }

  /** Called by the shared board/drawer Run agent handler. Never replay a start on restore. */
  run = () => {
    this.watch.setArmed(true);
    this.setArmed(true);
    if (
      this.watch.snapshot().phase === "verified" ||
      this.watch.snapshot().watching ||
      this.active
    )
      return;
    if (!this.record) {
      void this.start();
    } else if (this.ui.stage === "manual") {
      this.restore();
    }
  };
  submitKey = (apiKey: string) => {
    if (!this.armed || this.active || !apiKey) return;
    if (this.record?.stage === "started") this.resume(apiKey);
    else void this.start(apiKey);
  };
  select = (id: string) => {
    if (this.armed && this.ui.configs?.some((config) => config.id === id))
      void this.start(this.key, id);
  };
  retry = () => {
    if (
      !this.armed ||
      this.active ||
      this.watch.snapshot().phase === "verified"
    )
      return;
    if (this.record?.stage === "started" && this.ui.stage !== "expired") {
      this.resume();
      return;
    }
    if (this.ui.stage === "expired") this.save(null);
    void this.start();
  };

  private async start(apiKey = "", authConfigId?: string) {
    if (
      !this.armed ||
      this.active ||
      this.record?.stage === "started" ||
      this.watch.snapshot().phase === "verified"
    )
      return;
    if (this.record?.stage === "uncertain" && this.record.mode === "personal")
      return;
    if (this.record?.mode === "personal" && !apiKey) {
      this.show({
        stage: "project",
        message:
          "Enter your existing Composio project’s key to continue this attempt.",
      });
      return;
    }
    const id = this.record?.id ?? crypto.randomUUID();
    const controller = new AbortController();
    this.active = controller;
    this.key = "";
    // Preserve the attempted write before sending it, including across an interrupted response.
    this.save({ id, stage: "uncertain", mode: apiKey ? "personal" : "hosted" });
    this.show({
      stage: "starting",
      message: "Preparing the Buffer sign-in link…",
    });
    try {
      const result = await post(
        this.version,
        {
          action: "start",
          attemptId: id,
          ...(apiKey && { apiKey }),
          ...(authConfigId && { authConfigId }),
        },
        AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
      );
      if (this.active !== controller) return;
      if (result.status === "started") {
        const item: Attempt = {
          id,
          stage: "started",
          ticket: result.ticket,
          href: result.redirectUrl,
          expiresAt: result.expiresAt,
          mode: result.mode,
        };
        if (!isStarted(item)) throw new Error("Incomplete connection handoff.");
        this.save(item);
        this.resume(apiKey);
      } else if (
        result.status === "choose" &&
        Array.isArray(result.configs) &&
        result.configs.length &&
        result.configs.every(
          (config: { id?: string; name?: string }) =>
            config &&
            typeof config.id === "string" &&
            typeof config.name === "string",
        )
      ) {
        this.key = apiKey;
        this.save({ id, stage: "retry", mode: apiKey ? "personal" : "hosted" });
        this.show({
          stage: "choose",
          configs: result.configs,
          message: result.message,
        });
      } else if (
        result.status === "input" &&
        (result.reason === "expired" || result.reason === "terminal")
      ) {
        this.save({ id, stage: "expired" });
        this.show({ stage: "expired", message: result.message });
      } else if (
        ["project", "input", "retry", "uncertain"].includes(result.status)
      ) {
        this.save({
          id,
          stage: result.status,
          mode: apiKey ? "personal" : "hosted",
        });
        this.show({ stage: result.status, message: result.message });
      } else {
        throw new Error("Unrecognized creation outcome.");
      }
    } catch {
      if (this.active === controller)
        this.show({ stage: "uncertain", message: uncertainMessage });
    } finally {
      if (this.active === controller) this.active = undefined;
    }
  }
  observe(state: ConnectionWatchSnapshot) {
    if (state.phase === "verified") {
      this.finished();
      return;
    }
    if (
      this.record?.stage !== "started" ||
      this.ui.stage !== "consent" ||
      state.watching
    )
      return;
    if (
      state.phase === "input" &&
      (state.reason === "terminal" || state.reason === "expired")
    ) {
      this.save({ id: this.record.id, stage: "expired" });
      this.show({ stage: "expired", message: state.message });
    } else if (state.phase === "paused" || state.phase === "input") {
      this.show({
        stage: "resume",
        message:
          this.record.mode === "personal"
            ? state.message + " " + resumeMessage
            : state.message,
      });
    }
  }
  needsResumeKey() {
    return this.record?.mode === "personal";
  }
  finished() {
    if (this.record) this.save(null);
    this.key = "";
    if (this.ui.stage !== "idle") this.show(idleBuffer);
  }
  suspend = () => {
    this.armed = false;
    this.active?.abort();
    this.active = undefined;
    this.key = "";
    if (this.ui.stage !== "idle") this.show(idleBuffer);
  };
  useManual = () => {
    this.active?.abort();
    this.active = undefined;
    this.key = "";
    this.show({ stage: "manual", message: "" });
  };
  resumeWatch = () => {
    if (this.armed && !this.watch.snapshot().watching) this.resume();
  };
}

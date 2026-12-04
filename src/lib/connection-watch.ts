import type { ConnectionCheckResult } from "./connection-check";

export interface ConnectionInputs {
  accountId: string;
  userId: string;
  apiKey: string;
}

export interface ConnectionWatchSnapshot {
  phase:
    | "idle"
    | "checking"
    | "pending"
    | "verified"
    | "input"
    | "retry"
    | "paused";
  message: string;
  checkedAt: string | null;
  watching: boolean;
}

export const idleConnectionWatch: ConnectionWatchSnapshot = {
  phase: "idle",
  message: "",
  checkedAt: null,
  watching: false,
};

export interface WatchEnvironment {
  now(): number;
  visible(): boolean;
  later(fn: () => void, delay: number): number;
  clear(timer: number): void;
  readReceipt(): string | null;
  writeReceipt(at: string | null): void;
  check(
    input: ConnectionInputs,
    signal: AbortSignal,
  ): Promise<ConnectionCheckResult>;
}

const life = 5 * 60_000;
const requestLimit = 15_000;
const verifiedMessage =
  "Composio confirmed an active connection for the intended user and toolkit.";

function validTime(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

export function isConnectionCheckResult(
  value: unknown,
  versionId: string,
): value is ConnectionCheckResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<ConnectionCheckResult>;
  return (
    result.versionId === versionId &&
    validTime(result.checkedAt) &&
    typeof result.message === "string" &&
    !!result.message &&
    ["verified", "pending", "input", "retry"].includes(String(result.status))
  );
}

/** Owns one explicitly started check. Each new attempt has a distinct identity. */
export class ConnectionWatchController {
  private state = idleConnectionWatch;
  private listeners = new Set<() => void>();
  private allowed = false;
  private inputs?: ConnectionInputs;
  private request?: AbortController;
  private deadline?: number;
  private nextPoll?: number;
  private requestTimer?: number;
  private expires = 0;
  private delay = 3000;

  constructor(
    private versionId: string,
    private io: WatchEnvironment,
  ) {}

  snapshot = () => this.state;
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };

  private update(state: ConnectionWatchSnapshot) {
    this.state = state;
    this.listeners.forEach((notify) => notify());
  }

  setArmed(armed: boolean) {
    this.allowed = armed;
    if (!armed && this.inputs) {
      this.pause();
      return;
    }
    const at = this.io.readReceipt();
    if (this.state.phase === "idle" && validTime(at)) {
      this.update({
        phase: "verified",
        message: verifiedMessage,
        checkedAt: at,
        watching: false,
      });
    }
  }

  start = (values: ConnectionInputs) => {
    if (!this.allowed || this.inputs || this.state.phase === "verified") return;
    this.inputs = { ...values };
    this.delay = 3000;
    this.expires = this.io.now() + life;
    this.deadline = this.io.later(this.expire, life);
    this.update({
      phase: "checking",
      message: "Checking the connected account…",
      checkedAt: null,
      watching: true,
    });
    void this.poll();
  };

  private release() {
    // Clear the same object a pending request received, then invalidate its identity.
    if (this.inputs)
      this.inputs.apiKey = this.inputs.userId = this.inputs.accountId = "";
    this.inputs = undefined;
    const controller = this.request;
    this.request = undefined;
    controller?.abort();
    for (const timer of [this.deadline, this.nextPoll, this.requestTimer]) {
      if (timer !== undefined) this.io.clear(timer);
    }
    this.deadline = this.nextPoll = this.requestTimer = undefined;
  }

  pause = () => {
    if (!this.inputs) return;
    this.release();
    this.update({
      phase: "paused",
      message: "Checking stopped. Enter your details to start again.",
      checkedAt: null,
      watching: false,
    });
  };

  reset = () => {
    this.release();
    this.io.writeReceipt(null);
    this.update(idleConnectionWatch);
  };

  private expire = () => {
    if (!this.inputs) return;
    this.release();
    this.update({
      phase: "paused",
      message:
        "The five-minute check ended. Enter your details to check again.",
      checkedAt: null,
      watching: false,
    });
  };

  wake = () => {
    if (!this.inputs) return;
    if (this.nextPoll !== undefined) {
      this.io.clear(this.nextPoll);
      this.nextPoll = undefined;
    }
    if (this.io.now() >= this.expires) {
      this.expire();
      return;
    }
    if (this.io.visible() && !this.request) void this.poll();
  };

  private async poll() {
    const values = this.inputs;
    if (!values || this.request || !this.io.visible()) return;
    if (this.io.now() >= this.expires) {
      this.expire();
      return;
    }
    const controller = new AbortController();
    this.request = controller;
    this.requestTimer = this.io.later(() => controller.abort(), requestLimit);
    let result: ConnectionCheckResult | undefined;
    try {
      const response = await this.io.check(values, controller.signal);
      if (
        !controller.signal.aborted &&
        isConnectionCheckResult(response, this.versionId)
      )
        result = response;
    } catch {
      /* A network interruption may recover on the next read. */
    }
    if (values !== this.inputs || controller !== this.request) return;
    this.io.clear(this.requestTimer!);
    this.requestTimer = undefined;
    this.request = undefined;
    if (this.io.now() >= this.expires) {
      this.expire();
      return;
    }
    if (result?.status === "verified" || result?.status === "input") {
      this.release();
      if (result.status === "verified") this.io.writeReceipt(result.checkedAt);
      this.update({
        phase: result.status,
        checkedAt: result.checkedAt,
        message: result.message,
        watching: false,
      });
      return;
    }
    this.update({
      phase: result?.status === "pending" ? "pending" : "retry",
      message:
        result?.message ??
        "The connection checker could not complete this read.",
      checkedAt: result?.checkedAt ?? null,
      watching: true,
    });
    if (this.io.visible()) {
      this.nextPoll = this.io.later(this.wake, this.delay);
      this.delay = Math.min(this.delay * 2, 30_000);
    }
  }
}

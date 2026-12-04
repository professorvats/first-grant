"use client";

import { useId, useState, type FormEvent } from "react";
import { ArrowUpRight } from "lucide-react";
import type { ConnectionWatchState } from "./ConnectionWatch";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import styles from "./ConnectionWatch.module.css";

export function BufferConnection({ watch }: { watch: ConnectionWatchState }) {
  const id = useId();
  const [selection, setSelection] = useState("");
  const { buffer, bufferUi: ui } = watch;
  if (!buffer) return null;
  function useProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const key = String(new FormData(form).get("projectKey") ?? "");
    form.reset();
    buffer?.submitKey(key);
  }

  return (
    <div data-buffer-connection className={styles.bufferActions}>
      {ui.stage === "consent" && ui.href ? (
        <Button asChild size="sm">
          <a
            href={ui.href}
            referrerPolicy="no-referrer"
            rel="noopener noreferrer"
            target="_blank"
          >
            Sign in to Buffer <ArrowUpRight />
          </a>
        </Button>
      ) : ui.stage === "choose" ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            buffer.select(selection);
          }}
          className={styles.bufferForm}
        >
          <Label htmlFor={id}>Buffer OAuth configuration</Label>
          <div>
            <Select value={selection} onValueChange={setSelection}>
              <SelectTrigger id={id} aria-label="Buffer OAuth configuration">
                <SelectValue placeholder="Choose a configuration" />
              </SelectTrigger>
              <SelectContent>
                {ui.configs?.map((config) => (
                  <SelectItem key={config.id} value={config.id}>
                    {config.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="submit"
              size="sm"
              disabled={!ui.configs?.some((item) => item.id === selection)}
            >
              Use configuration
            </Button>
          </div>
        </form>
      ) : ui.stage === "project" ||
        ui.stage === "input" ||
        (ui.stage === "resume" && buffer.needsResumeKey()) ? (
        <form
          autoComplete="off"
          onSubmit={useProject}
          className={styles.bufferForm}
        >
          <Label htmlFor={id}>Composio project API key</Label>
          <div>
            <Input
              id={id}
              name="projectKey"
              type="password"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={512}
              aria-describedby={id + "-privacy"}
            />
            <Button type="submit" size="sm">
              {ui.stage === "resume"
                ? "Resume checking"
                : "Continue with project"}
            </Button>
          </div>
          <p id={id + "-privacy"} className={styles.hint}>
            {ui.stage === "resume"
              ? "The key stays in memory while this board checks the existing connection."
              : "First Grant uses the key to find a Buffer OAuth configuration and create one test connection. The key stays in memory."}
          </p>
          {ui.stage === "input" && (
            <Button asChild variant="link" size="sm" className="w-fit px-0">
              <a href="https://dashboard.composio.dev/~/project/auth-configs" target="_blank" rel="noopener noreferrer">
                Open Composio Auth Configs <ArrowUpRight />
              </a>
            </Button>
          )}
        </form>
      ) : ui.stage === "resume" ? (
        <Button size="sm" onClick={buffer.resumeWatch}>
          Resume checking
        </Button>
      ) : ui.stage === "expired" ? (
        <Button size="sm" onClick={buffer.retry}>
          Start a new test connection
        </Button>
      ) : ui.stage === "uncertain" && buffer.needsResumeKey() ? (
        <p className={styles.hint}>
          Look for the existing Buffer connection in your Composio project. You
          can verify its connected account below.
        </p>
      ) : ui.stage === "uncertain" ? (
        <Button size="sm" variant="outline" onClick={buffer.retry}>
          Recover existing attempt
        </Button>
      ) : ui.stage === "retry" ? (
        <Button size="sm" variant="outline" onClick={buffer.retry}>
          Retry setup
        </Button>
      ) : ui.stage === "idle" ? (
        <Button size="sm" onClick={buffer.run}>
          Start Buffer connection
        </Button>
      ) : null}
    </div>
  );
}

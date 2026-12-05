"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, Check, FileJson2 } from "lucide-react";
import type { Distribution, RegistrationFields } from "../data/linear-manifest";
import type { BoardAgentState } from "./BoardAgent";
import {
  draftSignature,
  exampleLinearFields,
  isExampleDraft,
  linearOverrideKey,
  readLinearDraft,
  saveLinearDraft,
} from "../lib/linear-draft-progress";
import { readProgressSnapshot } from "../lib/task-progress";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import styles from "./LinearManifest.module.css";

const fields: {
  key: keyof RegistrationFields;
  label: string;
  type: "text" | "url";
  placeholder: string;
}[] = [
  {
    key: "appName",
    label: "App display name",
    type: "text",
    placeholder: "Acme Assistant",
  },
  {
    key: "developer",
    label: "Developer or company",
    type: "text",
    placeholder: "Acme",
  },
  {
    key: "homepage",
    label: "Public homepage",
    type: "url",
    placeholder: "https://your-app.com",
  },
  {
    key: "callback",
    label: "OAuth callback URL",
    type: "url",
    placeholder: "https://your-app.com/oauth/linear/callback",
  },
];

export default function LinearManifest({
  distribution,
  versionId,
  agent,
  onReview,
}: {
  distribution: Distribution;
  versionId: string;
  agent?: Pick<BoardAgentState, "armed" | "running" | "result" | "pause">;
  onReview?: () => void;
}) {
  const id = useId();
  const [values, setValues] = useState<RegistrationFields>(
    () => readLinearDraft(versionId).fields,
  );
  const [errors, setErrors] = useState<
    Partial<Record<keyof RegistrationFields, string>>
  >({});
  const [outcome, setOutcome] = useState<{
    validatedFrom: RegistrationFields;
    distribution: Distribution;
    url: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const request = useRef(0);
  const signature = draftSignature(values);
  const agentVerifiedAt =
    agent?.result?.status === "verified" ? agent.result.checkedAt : undefined;
  const valid =
    outcome &&
    draftSignature(outcome.validatedFrom) === signature &&
    outcome.distribution === distribution;
  useEffect(
    () => () => {
      request.current++;
    },
    [versionId],
  );

  // Rebuild the provider URL from schema-checked fields; never trust a stored redirect.
  useEffect(() => {
    const draft = readLinearDraft(versionId);
    if (valid || draft.receipt?.signature !== signature) return;
    let active = true;
    const stillCurrent = () =>
      active && draftSignature(readLinearDraft(versionId).fields) === signature;
    void import("../data/linear-manifest")
      .then(({ buildManifest, validateManifest, linearReviewUrl }) => {
        if (!stillCurrent()) return;
        const manifest = buildManifest(values, distribution);
        if (validateManifest(manifest)) {
          setOutcome({
            validatedFrom: values,
            distribution,
            url: linearReviewUrl(manifest),
          });
        } else {
          saveLinearDraft(versionId, { fields: values });
        }
      })
      .catch(() => {
        if (stillCurrent()) {
          setErrorMessage(
            "The review link could not be restored. Validate the draft again.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [versionId, distribution, signature, valid, values, agentVerifiedAt]);

  function edit(next: RegistrationFields) {
    request.current++;
    setValues(next);
    const { receipt } = readLinearDraft(versionId);
    saveLinearDraft(versionId, { fields: next, receipt });
    setErrors({});
    setErrorMessage("");
    if (draftSignature(next) !== signature) setOutcome(null);
  }

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (agent?.armed) return;
    const form = event.currentTarget;
    const currentRequest = ++request.current;
    const manualRevision = readProgressSnapshot(linearOverrideKey(versionId));
    setBusy(true);
    setErrorMessage("");
    try {
      const {
        buildManifest,
        validateManifest,
        linearReviewUrl,
        registrationErrors,
      } = await import("../data/linear-manifest");
      if (
        currentRequest !== request.current ||
        draftSignature(readLinearDraft(versionId).fields) !== signature ||
        readProgressSnapshot(linearOverrideKey(versionId)) !== manualRevision
      )
        return;
      const manifest = buildManifest(values, distribution);
      if (validateManifest(manifest)) {
        const url = linearReviewUrl(manifest);
        saveLinearDraft(versionId, {
          fields: values,
          receipt: { signature, manualRevision },
        });
        setErrors({});
        setOutcome({
          validatedFrom: values,
          distribution,
          url,
        });
      } else {
        const previous = readLinearDraft(versionId).receipt;
        saveLinearDraft(versionId, {
          fields: values,
          receipt: previous?.signature === signature ? undefined : previous,
        });
        const problems = registrationErrors(validateManifest.errors);
        setErrors(problems);
        setOutcome(null);
        const first = fields.find((field) => problems[field.key]);
        if (first)
          (
            form.elements.namedItem(first.key) as HTMLInputElement | null
          )?.focus();
        else
          setErrorMessage(
            "Linear’s schema rejected this configuration. Check the fields and try again.",
          );
      }
    } catch {
      if (currentRequest !== request.current) return;
      setErrorMessage(
        "The schema checker could not load. Retry when your connection is available.",
      );
    } finally {
      if (currentRequest === request.current) setBusy(false);
    }
  }

  return (
    <Card
      aria-labelledby={id + "-title"}
      id="linear-manifest"
      className={styles.tool}
    >
      <CardHeader className={styles.header}>
        <CardTitle id={id + "-title"} className={styles.heading}>
          <FileJson2 aria-hidden="true" size={19} />
          Prepare app configuration
        </CardTitle>
        <CardDescription>
          Check the {distribution === "private" ? "single-workspace" : "public"}{" "}
          application against Linear’s published manifest schema, then review
          the prefilled form in Linear.
        </CardDescription>
      </CardHeader>
      <CardContent className={styles.content}>
        <form onSubmit={check} noValidate>
          <div className={styles.fields}>
            {fields.map((field) => {
              const issue = errors[field.key];
              const inputId = id + field.key;
              return (
                <div key={field.key} className={styles.field}>
                  <Label htmlFor={inputId}>{field.label}</Label>
                  <Input
                    id={inputId}
                    name={field.key}
                    type={field.type}
                    autoComplete="off"
                    spellCheck={false}
                    disabled={busy}
                    value={values[field.key]}
                    placeholder={field.placeholder}
                    onChange={(event) =>
                      edit({ ...values, [field.key]: event.target.value })
                    }
                    aria-required="true"
                    aria-invalid={Boolean(issue)}
                    aria-describedby={issue ? inputId + "-error" : undefined}
                  />
                  {issue && (
                    <span id={inputId + "-error"} className={styles.error}>
                      {issue}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className={styles.actions}>
            {agent?.armed ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={(event) => {
                  event.preventDefault();
                  agent.pause();
                }}
              >
                Pause checks
              </Button>
            ) : (
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Checking…" : "Validate configuration"}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => edit({ ...exampleLinearFields })}
            >
              Use example details
            </Button>
          </div>
          <div aria-live="polite">
            {agent?.armed && !valid && (
              <p className={styles.privacy}>
                {agent.running
                  ? "Checking your draft…"
                  : agent.result?.status === "blocked"
                    ? agent.result.message
                    : "The agent checks your changes as you edit."}
              </p>
            )}
            {errorMessage && <p className={styles.error}>{errorMessage}</p>}
            {valid && outcome && (
              <div className={styles.success}>
                <span>
                  <Check size={15} aria-hidden="true" />
                  {isExampleDraft(values)
                    ? "Example passed. Enter your app details to complete preparation."
                    : "Schema check passed"}
                </span>
                <Button asChild variant="outline" size="sm">
                  <a
                    href={outcome.url}
                    onClick={() => {
                      if (agent?.armed && !isExampleDraft(values)) onReview?.();
                    }}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Review in Linear
                    <ArrowUpRight aria-hidden="true" />
                  </a>
                </Button>
              </div>
            )}
          </div>
          <p className={styles.privacy}>
            These fields stay in this tab until you choose Review in Linear. Use
            public registration details only.
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

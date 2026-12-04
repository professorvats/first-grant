"use client";

import { useId, useState, type FormEvent } from "react";
import { ArrowUpRight, Check, FileJson2 } from "lucide-react";
import type { Distribution, RegistrationFields } from "../data/linear-manifest";
import styles from "./LinearManifest.module.css";

const empty: RegistrationFields = { appName: "", developer: "", homepage: "", callback: "" };
const sample: RegistrationFields = {
  appName: "Acme Assistant", developer: "Acme",
  homepage: "https://example.org", callback: "https://example.org/oauth/linear/callback",
};
const fields: { key: keyof RegistrationFields; label: string; type: "text" | "url"; placeholder: string }[] = [
  { key: "appName", label: "App display name", type: "text", placeholder: "Acme Assistant" },
  { key: "developer", label: "Developer or company", type: "text", placeholder: "Acme" },
  { key: "homepage", label: "Public homepage", type: "url", placeholder: "https://your-app.com" },
  { key: "callback", label: "OAuth callback URL", type: "url", placeholder: "https://your-app.com/oauth/linear/callback" },
];

export default function LinearManifest({ distribution = "private" }: { distribution?: Distribution }) {
  const id = useId();
  const [values, setValues] = useState<RegistrationFields>(empty);
  const [errors, setErrors] = useState<Partial<Record<keyof RegistrationFields, string>>>({});
  const [outcome, setOutcome] = useState<{ validatedFrom: RegistrationFields; distribution: Distribution; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const valid = outcome?.validatedFrom === values && outcome?.distribution === distribution;

  function edit(next: RegistrationFields) {
    setValues(next);
    setErrors({});
    setErrorMessage("");
    setOutcome(null);
  }

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setErrorMessage("");
    try {
      const { buildManifest, validateManifest, linearReviewUrl, registrationErrors } = await import("../data/linear-manifest");
      const manifest = buildManifest(values, distribution);
      if (validateManifest(manifest)) {
        setErrors({});
        setOutcome({ validatedFrom: values, distribution, url: linearReviewUrl(manifest) });
      } else {
        const problems = registrationErrors(validateManifest.errors);
        setErrors(problems);
        setOutcome(null);
        const first = fields.find((field) => problems[field.key]);
        if (first) (form.elements.namedItem(first.key) as HTMLInputElement | null)?.focus();
        else setErrorMessage("Linear’s schema rejected this configuration. Check the fields and try again.");
      }
    } catch {
      setErrorMessage("The schema checker could not load. Retry when your connection is available.");
    } finally {
      setBusy(false);
    }
  }

  return <section aria-labelledby={id + "-title"} id="linear-manifest" className={styles.tool}>
    <div className={styles.heading}>
      <FileJson2 aria-hidden="true" size={23} strokeWidth={1.7} />
      <h2 id={id + "-title"}>Prepare app configuration</h2>
    </div>
    <p className={styles.description}>Check your {distribution === "private" ? "single-workspace" : "public"} app against Linear’s manifest schema, then review the prefilled form in Linear.</p>
    <form onSubmit={check} noValidate>
      <div className={styles.fields}>
        {fields.map((field) => {
          const issue = errors[field.key];
          const inputId = id + field.key;
          return <div key={field.key} className={styles.field}>
            <label htmlFor={inputId}>{field.label}</label>
            <input id={inputId} name={field.key} type={field.type} autoComplete="off" spellCheck={false}
              disabled={busy} value={values[field.key]} placeholder={field.placeholder}
              onChange={(event) => edit({ ...values, [field.key]: event.target.value })}
              aria-required="true" aria-invalid={Boolean(issue)} aria-describedby={issue ? inputId + "-error" : undefined} />
            {issue && <span id={inputId + "-error"} className={styles.error}>{issue}</span>}
          </div>;
        })}
      </div>
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy}>{busy ? "Checking…" : "Validate configuration"}</button>
        <button type="button" className={styles.example} disabled={busy} onClick={() => edit({ ...sample })}>Use example details</button>
      </div>
      <div aria-live="polite">
        {errorMessage && <p className={styles.error}>{errorMessage}</p>}
        {valid && outcome && <div className={styles.success}>
          <span><Check size={16} aria-hidden="true" /> Schema check passed</span>
          <a href={outcome.url} target="_blank" rel="noopener noreferrer">Review in Linear <ArrowUpRight aria-hidden="true" size={15} /></a>
        </div>}
      </div>
      <p className={styles.privacy}>These fields stay in this tab until you choose Review in Linear. Use public registration details only.</p>
    </form>
  </section>;
}

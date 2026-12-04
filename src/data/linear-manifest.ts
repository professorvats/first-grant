import validateManifest from "./generated/linear-validator.cjs";
import type { ErrorObject } from "ajv";
export { validateManifest };

export type Distribution = "private" | "public";
export interface RegistrationFields {
  appName: string;
  developer: string;
  homepage: string;
  callback: string;
}

export function buildManifest(fields: RegistrationFields, distribution: Distribution) {
  return {
    schemaVersion: "1.0.0",
    distribution,
    developer: { name: fields.developer.trim() },
    oauth: {
      client_name: fields.appName.trim(),
      client_uri: fields.homepage.trim(),
      redirect_uris: fields.callback.trim() ? [fields.callback.trim()] : [],
      grant_types: ["authorization_code"],
    },
  };
}

export function linearReviewUrl(manifest: ReturnType<typeof buildManifest>) {
  const url = new URL("https://linear.app/settings/api/applications/new");
  url.searchParams.set("manifest", JSON.stringify(manifest));
  return url.toString();
}

export function registrationErrors(errors: ErrorObject[] | null | undefined) {
  const messages: Partial<Record<keyof RegistrationFields, string>> = {};
  for (const error of errors ?? []) {
    const path = error.instancePath;
    if (path === "/oauth/client_name") {
      messages.appName = error.keyword === "pattern"
        ? "Choose a name without “Linear” or URL text. Try “Acme Assistant”."
        : "Enter a display name between 2 and 80 characters.";
    } else if (path === "/developer/name") {
      messages.developer = "Enter a developer or company name between 2 and 80 characters.";
    } else if (path === "/oauth/client_uri") {
      messages.homepage = "Enter a complete homepage URL beginning with http:// or https://.";
    } else if (path.startsWith("/oauth/redirect_uris")) {
      messages.callback = "Enter the complete HTTP or HTTPS URL your app uses for its callback.";
    }
  }
  return messages;
}

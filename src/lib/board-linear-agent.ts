import type { RegistrationFields } from "../data/linear-manifest";
import {
  draftSignature,
  isExampleDraft,
  linearOverrideKey,
  linearSeedDistribution,
  readLinearDraft,
  saveLinearDraft,
} from "./linear-draft-progress";
import { readProgressSnapshot } from "./task-progress";

type PreparationResult = {
  status: "verified" | "input";
  message: string;
  url?: string;
};

const fieldLabels: Record<keyof RegistrationFields, string> = {
  appName: "app display name",
  developer: "developer or company",
  homepage: "public homepage",
  callback: "OAuth callback URL",
};

export async function runLinearPreparation(
  versionId: string,
  signal?: AbortSignal,
): Promise<PreparationResult> {
  const distribution = linearSeedDistribution(versionId);
  if (!distribution || typeof window === "undefined") {
    return {
      status: "input",
      message:
        "Open a Linear starter guide to prepare its registration in this tab.",
    };
  }

  const { fields } = readLinearDraft(versionId);
  const signature = draftSignature(fields);
  const overrideKey = linearOverrideKey(versionId);
  const manualRevision = readProgressSnapshot(overrideKey);
  const missing = (Object.keys(fieldLabels) as (keyof RegistrationFields)[])
    .filter((key) => !fields[key].trim())
    .map((key) => fieldLabels[key]);
  if (missing.length) {
    return {
      status: "input",
      message:
        "Enter your " +
        new Intl.ListFormat("en").format(missing) +
        " in Configuration.",
    };
  }
  if (isExampleDraft(fields)) {
    return {
      status: "input",
      message:
        "The form contains example details. Enter your own app details in Configuration.",
    };
  }

  try {
    const {
      buildManifest,
      validateManifest,
      registrationErrors,
      linearReviewUrl,
    } = await import("../data/linear-manifest");
    const current = readLinearDraft(versionId);
    if (
      signal?.aborted ||
      draftSignature(current.fields) !== signature ||
      readProgressSnapshot(overrideKey) !== manualRevision
    ) {
      return {
        status: "input",
        message:
          "Your draft or task status changed during validation. Run the agent again to check the current draft.",
      };
    }

    const manifest = buildManifest(current.fields, distribution);
    if (!validateManifest(manifest)) {
      const problems = Object.values(
        registrationErrors(validateManifest.errors),
      );
      return {
        status: "input",
        message:
          problems.join(" ") ||
          "Linear’s schema rejected the draft. Check the registration fields in Configuration.",
      };
    }

    const url = linearReviewUrl(manifest);
    if (
      current.receipt?.signature !== signature ||
      current.receipt.manualRevision !== manualRevision
    ) {
      saveLinearDraft(versionId, {
        fields: current.fields,
        receipt: { signature, manualRevision },
      });
    }
    return {
      status: "verified",
      message:
        "Your draft passed Linear’s manifest schema. Sign in to Linear to review and create the app.",
      url,
    };
  } catch {
    return {
      status: "input",
      message:
        "The schema checker could not finish. Retry when the page is available.",
    };
  }
}

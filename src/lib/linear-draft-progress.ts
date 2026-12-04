import type { Distribution, RegistrationFields } from "../data/linear-manifest";
import {
  notifyTaskProgress,
  readProgressSnapshot,
  saveProgressSnapshot,
  taskProgressKey,
} from "./task-progress";

export interface LinearDraft {
  fields: RegistrationFields;
  receipt?: { signature: string; manualRevision: string | null };
}

export function linearSeedDistribution(
  versionId: string,
): Distribution | undefined {
  if (versionId === "linear-public-v1") return "public";
  if (versionId === "linear-private-v1") return "private";
}

export function draftSignature(fields: RegistrationFields) {
  return JSON.stringify([
    fields.appName.trim(),
    fields.developer.trim(),
    fields.homepage.trim(),
    fields.callback.trim(),
  ]);
}

export const exampleLinearFields: RegistrationFields = {
  appName: "Acme Assistant",
  developer: "Acme",
  homepage: "https://example.org",
  callback: "https://example.org/oauth/linear/callback",
};

export function isExampleDraft(fields: RegistrationFields) {
  return draftSignature(fields) === draftSignature(exampleLinearFields);
}

const empty = { appName: "", developer: "", homepage: "", callback: "" };
const temporary = new Map<string, string>();
export const linearOverrideKey = (versionId: string) =>
  taskProgressKey(versionId) + ":prepare-override";
const draftKey = (versionId: string) =>
  "first-grant:linear-manifest:" + versionId;

export function readLinearDraft(versionId: string): LinearDraft {
  const distribution = linearSeedDistribution(versionId);
  if (distribution) {
    try {
      const raw =
        temporary.get(versionId) ??
        window.sessionStorage.getItem(draftKey(versionId)) ??
        window.sessionStorage.getItem(
          "first-grant:linear-manifest:" + distribution,
        );
      const saved = raw && JSON.parse(raw);
      const fields = saved?.fields ?? saved; // Original drafts stored the four fields directly.
      if (
        fields &&
        Object.keys(empty).every((key) => typeof fields[key] === "string")
      ) {
        const receipt = saved.receipt;
        return {
          fields,
          receipt:
            receipt &&
            typeof receipt.signature === "string" &&
            (receipt.manualRevision === null ||
              typeof receipt.manualRevision === "string")
              ? receipt
              : undefined,
        };
      }
    } catch {
      /* Storage is optional; new edits can still be held in memory. */
    }
  }
  return { fields: empty };
}

export function saveLinearDraft(versionId: string, draft: LinearDraft) {
  if (!linearSeedDistribution(versionId)) return;
  const raw = JSON.stringify(draft);
  try {
    window.sessionStorage.setItem(draftKey(versionId), raw);
    temporary.delete(versionId);
  } catch {
    temporary.set(versionId, raw);
  }
  notifyTaskProgress(taskProgressKey(versionId));
}

export function hasLinearPreparation(versionId: string) {
  if (!linearSeedDistribution(versionId)) return false;
  const { fields, receipt } = readLinearDraft(versionId);
  return (
    !!receipt &&
    receipt.signature === draftSignature(fields) &&
    !isExampleDraft(fields) &&
    receipt.manualRevision ===
      readProgressSnapshot(linearOverrideKey(versionId))
  );
}

/** A manual move supersedes existing receipts in every tab, without sharing draft fields. */
export function overrideLinearPreparation(versionId: string) {
  if (linearSeedDistribution(versionId))
    saveProgressSnapshot(linearOverrideKey(versionId), crypto.randomUUID());
}

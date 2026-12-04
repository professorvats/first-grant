import type { Guide } from "../lib/types";
import { driveGuides } from "./google-drive";
import { notionGuides } from "./notion";
import { linearGuides } from "./linear";
import driveWholeV1 from "./archive/drive-whole-v1.json";
import notionMarketplaceV1 from "./archive/notion-marketplace-v1.json";

export const seedGuides: Guide[] = [...driveGuides, ...notionGuides, ...linearGuides];

// Revised starter guides get new IDs. Keep earlier published snapshots available by link.
const publishedGuides = [...seedGuides, driveWholeV1 as Guide, notionMarketplaceV1 as Guide];
export function getSeedGuide(versionId: string): Guide | undefined {
  return publishedGuides.find(guide => guide.versionId === versionId);
}

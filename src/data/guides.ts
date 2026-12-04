import type { Guide } from "../lib/types";
import { drivePickedGuide, driveWholeGuide } from "./google-drive";
import { notionGuides } from "./notion";
import { linearGuides } from "./linear";
import driveWholeV1 from "./archive/drive-whole-v1.json";
import notionMarketplaceV1 from "./archive/notion-marketplace-v1.json";

export const seedGuides: Guide[] = [drivePickedGuide, ...notionGuides, ...linearGuides];

// Earlier published snapshots remain available through their original share links.
const publishedGuides = [...seedGuides, driveWholeGuide, driveWholeV1 as Guide, notionMarketplaceV1 as Guide];
export function getSeedGuide(versionId: string): Guide | undefined {
  return publishedGuides.find(guide => guide.versionId === versionId);
}

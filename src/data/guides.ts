import type { Guide } from "../lib/types";
import { driveGuides } from "./google-drive";
import { notionGuides } from "./notion";
import { linearGuides } from "./linear";

export const seedGuides: Guide[] = [...driveGuides, ...notionGuides, ...linearGuides];

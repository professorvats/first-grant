import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const normalize = (value) => value.normalize("NFKC").toLowerCase();
const ignoredWords = new Set(["a", "an", "the", "is", "it", "was", "do", "did", "i", "we", "how", "what", "my", "our", "to", "for", "about"]);

export function memoryDirectory() {
  const directory = process.env.FIRST_GRANT_MEMORY_DIR;
  if (directory && !path.isAbsolute(directory)) throw new Error("Set FIRST_GRANT_MEMORY_DIR to an absolute directory for this project.");
  return directory || path.resolve(".first-grant", "agent-memory");
}

export async function saveEntry(fields, directory = memoryDirectory()) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  try {
    await writeFile(path.join(directory, ".gitignore"), "*\n", { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  const id = randomUUID();
  const record = { ...fields, formatVersion: 1, id, threadId: fields.threadId || id, savedAt: new Date().toISOString() };
  const temporary = path.join(directory, "." + id + ".tmp");
  try {
    await writeFile(temporary, JSON.stringify(record, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    await rename(temporary, path.join(directory, id + ".json"));
  } finally {
    await rm(temporary, { force: true });
  }
  return record;
}

export async function entry(id, directory = memoryDirectory()) {
  if (!uuid.test(id)) throw new Error("Invalid memory ID.");
  try {
    const record = JSON.parse(await readFile(path.join(directory, id + ".json"), "utf8"));
    if (record.id !== id || record.formatVersion !== 1 || !uuid.test(record.threadId)) {
      throw new Error("Invalid First Grant memory record " + id);
    }
    return record;
  } catch (error) {
    if (error.code === "ENOENT") throw new Error("Memory ID was not found in this project.");
    throw error;
  }
}

async function records(directory) {
  let files;
  try {
    files = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const result = [];
  for (const file of files) {
    const id = path.basename(file.name, ".json");
    if (file.isFile() && file.name === id + ".json" && uuid.test(id)) result.push(await entry(id, directory));
  }
  return result;
}

export async function readThread(id, directory = memoryDirectory()) {
  const record = await entry(id, directory);
  const root = record.threadId === id ? record : await entry(record.threadId, directory);
  const updates = (await records(directory)).filter(item => item.threadId === root.id && item.id !== root.id);
  updates.sort((a,b) => a.savedAt.localeCompare(b.savedAt) || a.id.localeCompare(b.id));
  return { root, updates };
}

export async function searchMemory(query, limit, directory = memoryDirectory()) {
  const needle = normalize(query.trim());
  const words = [...new Set(needle.match(/[\p{L}\p{N}]+/gu) || [])].filter(word => !ignoredWords.has(word));
  const matches = [];
  for (const record of await records(directory)) {
    const body = normalize([record.provider, record.question, record.answer, record.status, record.nextAction].filter(Boolean).join(" "));
    const score = words.reduce((sum, word) => sum + Number(body.includes(word)), 0) +
      (needle && body.includes(needle) ? 10 : 0);
    if (!needle || score) matches.push({ record, score });
  }
  matches.sort((a,b) => b.score - a.score || b.record.savedAt.localeCompare(a.record.savedAt) || b.record.id.localeCompare(a.record.id));
  return matches.slice(0, limit).map(({ record }) => {
    const { id, threadId, savedAt, question, answer, provider, status, nextAction, guideUrl } = record;
    return { id, threadId, savedAt, question, answer: answer.slice(0, 600), provider, status, nextAction, guideUrl };
  });
}

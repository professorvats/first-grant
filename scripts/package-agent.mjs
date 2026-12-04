import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
mkdirSync(root + "public", { recursive: true });
const files = ["SKILL.md", "package.json", "package-lock.json", "scripts", "tests"];
execFileSync("tar", ["-czf", root + "public/first-grant-agent.tar.gz", "-C", root + "skills", ...files.map(file => "first-grant/" + file)], {
  env: { ...process.env, COPYFILE_DISABLE: "1" },
});

import path from "node:path";
import { fileURLToPath } from "node:url";
import { operations } from "./tools.mjs";

const [command, arg] = process.argv.slice(2);
const print = value => console.log(JSON.stringify(value, null, 2));

try {
  if (!command || command === "--help") {
    console.log("First Grant agent CLI\n  config [project-directory]  Print MCP client configuration\n  lookup | remember | recall | read  Supply a JSON object as the next argument or on stdin\nSee SKILL.md for input examples.");
  } else if (command === "config") {
    const directory = path.resolve(arg || ".");
    print({ mcpServers: { "first-grant": {
      command: process.execPath, args: [fileURLToPath(new URL("./mcp.mjs", import.meta.url))],
      env: { FIRST_GRANT_MEMORY_DIR: path.join(directory, ".first-grant", "agent-memory"),
        ...(process.env.FIRST_GRANT_URL ? { FIRST_GRANT_URL: process.env.FIRST_GRANT_URL } : {}) },
    } } });
  } else {
    if (!Object.hasOwn(operations, command)) throw new Error("Unknown command. Run with --help.");
    let raw = arg;
    if (raw === undefined && !process.stdin.isTTY) {
      process.stdin.setEncoding("utf8");
      raw = "";
      for await (const part of process.stdin) raw += part;
    }
    const operation = operations[command];
    print(await operation.run(operation.inputSchema.parse(JSON.parse(raw || "{}")), undefined, message => console.error(message)));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

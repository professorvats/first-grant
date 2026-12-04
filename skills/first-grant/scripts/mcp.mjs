import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { operations } from "./tools.mjs";

if (!path.isAbsolute(process.env.FIRST_GRANT_MEMORY_DIR || "")) {
  throw new Error("Set FIRST_GRANT_MEMORY_DIR to this project's absolute memory directory. The CLI config command generates this setting.");
}

const server = new McpServer({ name: "first-grant", version: "1.0.0" }, {
  instructions: "For project questions, recall relevant history first. Use lookup for provider setup and read for full saved evidence. Use remember to record the actual answer or confirmed progress, linking the prior record ID. Keep credentials out of questions and notes.",
});
for (const [name, spec] of Object.entries(operations)) {
  server.registerTool("first_grant_" + name, {
    description: spec.description, inputSchema: spec.inputSchema,
  }, async (input, context) => {
    try {
      let progress = 0;
      const token = context._meta?.progressToken;
      const notify = token === undefined ? undefined : message => context.sendNotification({
        method: "notifications/progress", params: { progressToken: token, progress: ++progress, message },
      });
      const result = await spec.run(input, context.signal, notify);
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: error.message }] };
    }
  });
}
await server.connect(new StdioServerTransport());

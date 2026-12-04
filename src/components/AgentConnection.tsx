"use client";

import { Download, Plug } from "lucide-react";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "./ui/dialog";

export function AgentConnection() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline"><Plug aria-hidden="true" />Connect an agent</Button>
      </DialogTrigger>
      <DialogContent className="fg-connect-dialog">
        <DialogHeader>
          <DialogTitle>Connect your AI agent</DialogTitle>
          <DialogDescription>Give a local MCP client or shell-based agent access to First Grant guides and project memory.</DialogDescription>
        </DialogHeader>
        <ol>
          <li>Download and extract the connector. Open a terminal in the extracted <code>first-grant</code> folder with Node.js 22.16 or newer.</li>
          <li>Install the dependencies and generate a configuration for your project.
            <pre><code>{"npm ci\nnode scripts/cli.mjs config /absolute/path/to/your-project"}</code></pre>
          </li>
          <li>Add the printed server to your MCP client. For a shell-based agent, give it the included <code>SKILL.md</code>.</li>
        </ol>
        <p>Questions, answers and next actions are saved on your machine in <code>.first-grant/agent-memory/</code>. Agents using the same project can resume them.</p>
        <Button asChild><a href="/first-grant-agent.tar.gz" download><Download aria-hidden="true" />Download connector</a></Button>
      </DialogContent>
    </Dialog>
  );
}

---
name: first-grant
description: Look up OAuth setup and approval guides, save project questions and answers, and recall integration decisions, blockers, and next actions across agent sessions.
---

# First Grant

Use the First Grant MCP tools if connected. Otherwise run the matching CLI command with Node 22.16 or newer. Install dependencies once with `npm ci --prefix <skill-directory>`. Resolve the script relative to this SKILL.md. Run the CLI from the user's project, or set `FIRST_GRANT_MEMORY_DIR` to the same absolute directory used by their MCP client.

1. For questions about previous work, call `first_grant_recall` with a provider name or distinctive keywords. `first_grant_read` with any matching ID returns the original entry, its full evidence, and subsequent updates. Check timestamps when answering what happened most recently.
2. For provider setup, call `first_grant_lookup` with the public app name or official documentation URL in `provider`. Put the user's actual question in `question`. The question stays on this machine. The result includes a shareable guide URL, source passages, outstanding questions, owners, and the first next action. When asked to investigate an app or generate a new guide, set `refresh: true` even if a saved guide exists. Give the user the returned `guideUrl` and flag any open questions. The CLI streams research updates to stderr and MCP sends progress when the client requests it. A saved observation has a check date.
3. Answer the question from the evidence, distinguishing provider requirements from estimates and open questions. Record the actual answer using `first_grant_remember`. Pass the lookup or previous memory ID as `relatedId`. For a project question without a guide, save a standalone question and answer. Set `status` and `nextAction` when tracking work. Record completion when supported by the user's confirmation or an observed result. Omit passwords, keys, tokens and sensitive payloads.
4. Answer later follow-ups using the saved thread even when the guide service is offline. If an unrelated agent or workspace has its own memory folder it will see its own history.

## CLI examples

Each command takes the same JSON arguments as its MCP counterpart. JSON on stdin also works. Replace `<skill>` with this skill directory.

```sh
node <skill>/scripts/cli.mjs lookup '{"provider":"Slack","question":"Can our pilot use managed OAuth?"}'
node <skill>/scripts/cli.mjs remember '{"question":"What blocks our Slack pilot?","answer":"The customer admin still needs to approve installation.","status":"blocked","nextAction":"Ask the workspace admin to approve the app."}'
node <skill>/scripts/cli.mjs recall '{"query":"Slack pilot"}'
node <skill>/scripts/cli.mjs read '{"id":"<ID from lookup, recall or remember>"}'
```

The default store is `.first-grant/agent-memory/` under the CLI working directory. Each lookup and note creates a dated JSON record there. Related records share a thread ID. These files contain private project history. Limit folder access to the intended users and configure one folder per project.

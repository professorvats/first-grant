# First Grant

First Grant helps an agent builder answer two questions before promising a launch date. Who supplies the OAuth app their users will authorize? What has to happen before the first customer can connect? Search by provider name or official documentation URL, open the checklist, and share the exact version with a teammate.

[Working experience](https://first-grant-oauth-guides.sandycider8.chatgpt.site) · [Source repository](https://github.com/professorvats/first-grant)

## Try the demo

1. Open **Google Drive** and switch between reading files the user picks and reading the whole Drive. The first task, eligible use cases, and review estimate change with the requested permission.
2. Open **Linear** and click **Run agent** on the task board. Follow the handoff to **Configuration**, enter your draft, then return to **Tasks** and run the agent again. The name `Acme Linear Assistant` fails Linear’s schema. A valid personal draft produces a prefilled review link and moves **Prepare and validate the app manifest** to Done. The developer can then sign in to Linear to register it.
3. Search for a directory app, such as **Buffer**. Choose **Research**, or open **Sources → Research again** in a saved guide. On the task board, click **Run agent**. It checks the current toolkit to identify who supplies the OAuth app and shows the next setup action. The result includes what was observed and where to continue. Making the authenticated test call remains on the developer’s checklist.
4. Paste `https://itch.io/docs/api/oauth` to try a provider outside the directory. Watch the research, open a cited passage or blocker, and use **Share**. A recipient opens the same guide with their own personal progress.

## Run locally

Use Node 24 and npm. The default setup requires no API keys.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Use `npm run build && npm start` for production or the included Dockerfile. Run `npm test` and `npm run typecheck` for the local checks. To exercise the hosted Worker, D1, and browser with live research, run `npm run build:hosted`, install Chromium with `npx playwright install chromium`, then run `npm run verify:hosted -- --browser --live`.

Node uses local SQLite or PostgreSQL via `DATABASE_URL`. The public deployment uses a Worker with D1. Optional model drafting, evidence review and search settings are in [.env.example](.env.example). Keep keys server-side.

## Product decisions

A provider registration identifies the developer’s integration. Each user separately grants access to their account. The single-page workspace distinguishes a first test, customer distribution, and marketplace listing. It separates developer effort from provider wait time and identifies the owner and completion criterion for each task. [Composio’s managed OAuth directory](https://docs.composio.dev/toolkits/managed-auth)

```mermaid
flowchart LR
  Search[Name or website] --> Match{Saved guide?}
  Match -->|Yes| Guide[Versioned guide and checklist]
  Match -->|No or refresh| Fetch[Resolve provider and retrieve documentation]
  Fetch --> Review[Check evidence and attempt eligible public steps]
  Review --> Guide
  Guide --> Handoff[Developer or provider takes over]
```

Six curated scenarios across Google Drive, Notion and Linear demonstrate different launch paths. The searchable December 4, 2026 snapshot contains **687 OAuth toolkits**. Of these, 139 list a managed method. Refresh it with `node scripts/sync-oauth-directory.mjs`. The public demo uses key-free document retrieval and extraction. Optional model-assisted drafting and independent review use the same source passages. [Composio toolkit feed](https://docs.composio.dev/data/toolkits.json)

## What we checked

| Example | Observation and effect on the guide |
| --- | --- |
| Google Drive | Both scopes can read a file. Whole-Drive access adds an eligibility check against Google’s allowed app categories, restricted review, and a conditional assessment. [Scope guide](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) |
| Notion | Anonymous registration reached sign-in. The documented 5–10 business days covers the initial Marketplace response. Feedback and resubmission are separate from approval and direct distribution. [Marketplace review](https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing) |
| Linear | The published schema rejected a reserved app name and a missing callback, and accepted a corrected draft. The browser uses that schema for the handoff. [Provider schema](https://linear.app/.well-known/oauth-app-manifest.schema.json) |
| Generated guides | Buffer’s OAuth guide documents PKCE for all clients. Testing itch.io exposed a device-only registration passage incorrectly selected for a web app. The researcher checks section context and links to the web instructions. [Buffer OAuth](https://developers.buffer.com/guides/authentication.html#oauth) · [itch.io OAuth](https://itch.io/docs/api/oauth) |

## Limits

Hands-on estimates state their assumptions. Unknown review times stay open. Documentation coverage varies. The snapshot contains vendor links for 113 toolkits, and some portals block anonymous requests. For a free-text web guide, the agent may check the official registration entry point anonymously. It records completion only when it observes a supported handoff. A successful document lookup cannot verify a customer’s registration, consent, API call, or approval.

Manual status and order are browser-local per guide version. Linear validation applies to the current tab’s draft. Shared research checks travel with the version. Provider credentials, end-user tokens, and provider decisions stay outside the app.

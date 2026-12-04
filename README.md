# First Grant

First Grant helps an agent builder answer two questions before promising a launch date. Who supplies the OAuth app their users will authorize? What has to happen before the first customer can connect? Search by provider name or official documentation URL, open the checklist, and share the exact version with a teammate.

[Working experience](https://first-grant-oauth-guides.sandycider8.chatgpt.site) · [Source repository](https://github.com/professorvats/first-grant)

## Connect an AI agent

Use **Connect an agent** on the dashboard or any guide to download the local connector. Extract it, install its dependencies with `npm ci`, then run `node scripts/cli.mjs config /absolute/path/to/your-project` inside the extracted folder. Add the printed server entry to a local stdio MCP client, or give a shell-based agent the included `SKILL.md`. Requires Node.js 22.16 or newer.

The connector saves private questions and answers in the project's `.first-grant/agent-memory/` directory. Browser check results stay in the browser. **Download handoff** exports a guide's current tasks, owners, check outcome and sources as Markdown for another agent.

## Try the demo

**Fresh-input checks, December 5, 2026.** Todoist and Mastodon were absent from the 12 saved guides before testing. Both shared links reopened in separate browser tabs.

- **Todoist by name.** The original guide identified List Labels and left scope selection to the developer. The new guide pairs `GET /api/v1/labels` with `data:read`. Todoist’s scope table explicitly includes labels in this read-only permission. [Updated guide](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=8dc5ad80-66e5-47ee-a384-bf461e011234) · [Get Labels](https://developer.todoist.com/api/v1/labels.md) · [Permission scopes](https://developer.todoist.com/api/v1/authorization.md)
- **Oura by URL.** Oura was absent from the saved library. Starting from its API docs, the guide found that a valid user token can read the `id` field of `GET /v2/usercollection/personal_info` with zero named scopes. Its OAuth consent flow requests all available scopes when the parameter is blank. Both tests checked public guidance. Executing each call requires a consenting test account. [Scope test](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=f5d3cde1-f63e-4c1b-8d0c-4bd0cc71b631) · [Personal Info Routes](https://cloud.ouraring.com/v2/docs#tag/Personal-Info-Routes) · [Consent settings](https://cloud.ouraring.com/docs/authentication#oauth2-directing-users)
- **Mastodon by documentation URL.** The first run cited a callback note for registration. After correcting how passages are ranked, a second run identified instance registration at `POST /api/v1/apps`, user consent, token exchange and `GET /api/v1/accounts/verify_credentials`. The agent rechecked the registration passage. The authenticated call remains a developer task. [First run](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=f3e7fc16-955e-4935-bd66-940523516aab) · [Corrected Mastodon guide](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=56d1a0f7-933d-47eb-be61-4ccd110ac9ae)

Stack Exchange previously yielded a single callback task. Following its link to the current Stack Apps manual produced a guide covering registration, the application API key, PKCE, consent, the token exchange and a first read at /me. [Original guide](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=19026042-bf4b-4900-9a02-d26748b3d3d4) · [Corrected guide](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=5d406587-735d-4228-80d5-ce2683fcbe15)

1. From the dashboard, run the **Google Drive** check for files a user selects. The agent checks the permission against Google’s live Drive discovery document. Earlier whole-Drive links still open their original guide.
2. Open **Linear**, select **Run agent**, then **Open configuration**. Try the reserved name `Acme Linear Assistant`, enter your homepage and callback, then correct the name. The agent validates each changed draft and moves **Prepare and validate the app manifest** to Done when it passes. **Review in Linear** opens the prefilled registration. On return, the board asks you to confirm the part only the signed-in app owner can see.
3. Open the [Buffer board](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=9b6704da-abf6-4b1e-b6e6-573528f4c8c8) and click **Run agent**. With a configured demo project, the next action is **Sign in to Buffer**. Otherwise enter your Composio project key and First Grant looks up your enabled Buffer OAuth configuration. It generates a test-user ID, starts the connection and tracks the account ID Composio returns. Complete consent in the new tab. The board moves **Connect one test account** to Done after Composio confirms the matching account is active.
4. Enter an app name or paste its official OAuth documentation URL and select **Research app**. The agent starts a fresh investigation even when an older guide is available. Open a cited passage and use **Share**. A recipient opens the exact guide version with their own progress.

## Run locally

Use Node 24 and npm. The default setup requires no API keys.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Use `npm run build && npm start` for production or the included Dockerfile. Run `npm test` and `npm run typecheck` for the local checks. To exercise the hosted Worker, D1, and browser with live research, run `npm run build:hosted`, install Chromium with `npx playwright install chromium`, then run `npm run verify:hosted -- --browser --live`.

Node uses local SQLite or PostgreSQL via `DATABASE_URL`. The public deployment uses a Worker with D1. Optional model drafting, evidence review and search settings are in [.env.example](.env.example). Keep keys server-side.

### Enable Buffer sign-in for visitors

Register a Buffer OAuth app and configure it as **custom OAuth2** in a dedicated Composio test project. Use the callback shown by Composio. Set `FIRST_GRANT_COMPOSIO_API_KEY` and `FIRST_GRANT_BUFFER_AUTH_CONFIG_ID` in the server environment. For Sites, save the key as a runtime secret and deploy the version with those settings. Visitors can then sign in without handling IDs or project credentials. The demo allows eight host-funded starts per UTC day. The resulting grant belongs to that project and can be removed from its connected accounts. [Buffer OAuth registration](https://developers.buffer.com/guides/authentication.html#oauth) · [Composio Buffer toolkit](https://docs.composio.dev/toolkits/buffer)

Set `PUBLIC_ORIGIN` to the canonical HTTPS site origin to return visitors to their board after consent. First Grant supplies its return URL to the Connect Link. The Buffer OAuth app itself continues to use Composio’s callback. Composio projects with their own callback identity verifier must complete that verification before the account can become active. [Composio callback identity verification](https://docs.composio.dev/reference/v3/api-reference/connected-accounts)

## Product decisions

A provider registration identifies the developer’s integration. Each user separately grants access to their account. The single-page workspace distinguishes a first test, customer distribution, and marketplace listing. It separates developer effort from provider wait time and identifies the owner and completion criterion for each task. [Composio’s managed OAuth directory](https://docs.composio.dev/toolkits/managed-auth)

```mermaid
flowchart LR
  Search[Name or website] --> Match{Saved guide?}
  Match -->|Yes| Guide[Versioned guide and checklist]
  Match -->|No or refresh| Fetch[Resolve provider and retrieve documentation]
  Fetch --> Review[Check evidence and attempt eligible public steps]
  Review --> Guide
  Guide --> Run[Run the agent]
  Run --> Evidence{Can this step be verified?}
  Evidence -->|Draft edit or authenticated account check| Done[Record the check and move the card]
  Evidence -->|Private provider decision or setting| Handoff[Show the owner the completion criterion]
  Handoff -->|Owner confirms| Next[Show the next unfinished step]
  Done --> Next
```

Five curated setup options across Google Drive, Notion and Linear demonstrate different launch paths. The searchable December 4, 2026 snapshot contains **687 OAuth toolkits**. Of these, 139 list a managed method. Refresh it with `node scripts/sync-oauth-directory.mjs`. The public demo uses key-free document retrieval and extraction. Optional model-assisted drafting and independent review use the same source passages. [Composio toolkit feed](https://docs.composio.dev/data/toolkits.json)

## What we checked

| Example | Observation and effect on the guide |
| --- | --- |
| Google Drive | Both scopes can read a file. Whole-Drive access adds an eligibility check against Google’s allowed app categories, restricted review, and a conditional assessment. [Scope guide](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) |
| Notion | Anonymous registration reached sign-in. The documented 5–10 business days covers the initial Marketplace response. Feedback and resubmission are separate from approval and direct distribution. [Marketplace review](https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing) |
| Linear | The published schema rejected a reserved app name and a missing callback, and accepted a corrected draft. The browser uses that schema for the handoff. [Provider schema](https://linear.app/.well-known/oauth-app-manifest.schema.json) |
| Buffer connection | The agent requests a Composio Connect Link and checks its account, generated test user, toolkit and auth configuration before recording an active connection. Browser integration tests exercise host and personal projects against a controlled provider, including resume after reload and automatic completion after consent. [Create a Connect Link](https://docs.composio.dev/reference/v3/api-reference/connected-accounts/postConnectedAccountsLink) · [Check the account](https://docs.composio.dev/reference/v3/api-reference/connected-accounts/getConnectedAccountsByNanoid) |
| Generated guides | Buffer’s OAuth guide documents PKCE for all clients. Testing itch.io exposed a device-only registration passage incorrectly selected for a web app. The researcher checks section context and links to the web instructions. [Buffer OAuth](https://developers.buffer.com/guides/authentication.html#oauth) · [itch.io OAuth](https://itch.io/docs/api/oauth) |

## Limits

Hands-on estimates state their assumptions. Unknown review times stay open. Documentation coverage varies. The snapshot contains vendor links for 113 toolkits, and some portals block anonymous requests. For a free-text web guide, the agent may check the official registration entry point anonymously. It records completion only when it observes a supported handoff. A successful document lookup cannot verify a customer’s registration, consent, API call, or approval.

Manual status and order are browser-local per guide version. Linear drafts and connection receipts belong to the current tab. Shared links carry the guide and its public research. The Buffer flow creates a connection in the selected project and performs status reads. A pending attempt is scoped to this guide and tab. A personal project key stays in memory and must be re-entered after reload. The optional verifier for an existing connection remains read-only. First Grant never requests Buffer passwords, client secrets or end-user OAuth tokens.

# First Grant

First Grant helps an agent builder answer two questions before promising a launch date. Who supplies the OAuth app their users will authorize? What has to happen before the first customer can connect? Search by provider name or official documentation URL, open the checklist, and share the exact version with a teammate.

[Working experience](https://first-grant-oauth-guides.sandycider8.chatgpt.site) · [Source repository](https://github.com/professorvats/first-grant)

## Try the demo

1. Open **Google Drive** and switch between reading files the user picks and reading the whole Drive. The first task, eligible use cases, and review estimate change with the requested permission.
2. Open **Linear**, select **Run agent**, then **Open configuration**. Try the reserved name `Acme Linear Assistant`, enter your homepage and callback, then correct the name. The agent validates each changed draft and moves **Prepare and validate the app manifest** to Done when it passes. **Review in Linear** opens the prefilled registration. On return, the board asks you to confirm the part only the signed-in app owner can see.
3. Search for **Buffer** and choose **Research**. **Run agent** checks who supplies the OAuth app and locates the next setup action. If your app has started a Composio test connection, expand **Verify a test connection**. Enter the connected-account ID from that attempt, its intended user ID and your own project API key. Finish consent through your app’s Connect Link. While the board is open it rechecks on return and periodically for up to five minutes. A matching active connection moves **Connect one test account** to Done. **Pause agent** stops the watch.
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
  Guide --> Run[Run the agent]
  Run --> Evidence{Can this step be verified?}
  Evidence -->|Draft edit or authenticated account check| Done[Record the check and move the card]
  Evidence -->|Private provider decision or setting| Handoff[Show the owner the completion criterion]
  Handoff -->|Owner confirms| Next[Show the next unfinished step]
  Done --> Next
```

Six curated scenarios across Google Drive, Notion and Linear demonstrate different launch paths. The searchable December 4, 2026 snapshot contains **687 OAuth toolkits**. Of these, 139 list a managed method. Refresh it with `node scripts/sync-oauth-directory.mjs`. The public demo uses key-free document retrieval and extraction. Optional model-assisted drafting and independent review use the same source passages. [Composio toolkit feed](https://docs.composio.dev/data/toolkits.json)

## What we checked

| Example | Observation and effect on the guide |
| --- | --- |
| Google Drive | Both scopes can read a file. Whole-Drive access adds an eligibility check against Google’s allowed app categories, restricted review, and a conditional assessment. [Scope guide](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) |
| Notion | Anonymous registration reached sign-in. The documented 5–10 business days covers the initial Marketplace response. Feedback and resubmission are separate from approval and direct distribution. [Marketplace review](https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing) |
| Linear | The published schema rejected a reserved app name and a missing callback, and accepted a corrected draft. The browser uses that schema for the handoff. [Provider schema](https://linear.app/.well-known/oauth-app-manifest.schema.json) |
| Test connection | The live Composio endpoint required project authentication. Automated tests cover a pending connection becoming active, a mismatched user or toolkit, disabled or revoked accounts, and missing ownership evidence. The positive consent transition uses fixtures. [Connected-account API](https://docs.composio.dev/reference/v3/api-reference/connected-accounts/getConnectedAccountsByNanoid) |
| Generated guides | Buffer’s OAuth guide documents PKCE for all clients. Testing itch.io exposed a device-only registration passage incorrectly selected for a web app. The researcher checks section context and links to the web instructions. [Buffer OAuth](https://developers.buffer.com/guides/authentication.html#oauth) · [itch.io OAuth](https://itch.io/docs/api/oauth) |

## Limits

Hands-on estimates state their assumptions. Unknown review times stay open. Documentation coverage varies. The snapshot contains vendor links for 113 toolkits, and some portals block anonymous requests. For a free-text web guide, the agent may check the official registration entry point anonymously. It records completion only when it observes a supported handoff. A successful document lookup cannot verify a customer’s registration, consent, API call, or approval.

Manual status and order are browser-local per guide version. Linear draft validation and connection receipts belong to the current tab. A shared link carries the guide and its public research. The optional connection watch sends the supplied project key through First Grant to Composio for read-only lookups of the selected account. The app keeps the key in memory during the watch and saves only the verification timestamp. Reloading a pending watch requires re-entering the key. The site never requests the provider’s client secret or the end user’s OAuth tokens.

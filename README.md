# First Grant

First Grant is a dark, single-page shadcn/ui workspace. A developer building an agent can look up a provider, see what changes their launch date, and hand a teammate the exact setup checklist. Try **Google Drive → Read the whole Drive**, then switch to **Read files users pick**. The permission, review path, and next action change together.

[Open the working experience](https://first-grant-oauth-guides.sandycider8.chatgpt.site) · [Source repository](https://github.com/professorvats/first-grant)

## Try the three-minute demo

1. In the sidebar, open **OAuth process** to follow one developer registration through a user’s grant. Open Google Drive and switch between the two file-access scenarios. Open **Setup details** for the assumptions behind the estimate. Move a task from **To do** through **In progress** to **Done** and watch the completion bar.
2. Open Notion and compare direct installation with a Marketplace listing. Open Linear’s **Configuration** tab to validate an app manifest. Try the app name `Acme Linear Assistant`, correct it to `Acme Assistant`, then review the prefilled provider form.
3. Search for **Dropbox** or another app in Composio’s OAuth directory. **Open guide** takes you to a saved checklist. **Research** starts a live lookup in the same workspace. Watch the progress, inspect a source and an open question, then share the checklist. For apps outside the directory, enter a name or official documentation URL.

## Run locally

Use Node 24 and npm. The app runs with no service keys.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). For a production build, run `npm run build` and `npm start`. Run `npm test` and `npm run typecheck` to check the evidence, scenarios, manifest, and persistence. The Dockerfile packages the Node deployment.

For model-assisted research, copy `.env.example` to `.env.local` and configure a dedicated `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, or an OpenAI-compatible `OPENAI_BASE_URL` with `OPENAI_MODEL`. A local model can use a loopback endpoint. For example, point `OPENAI_BASE_URL` at `http://127.0.0.1:8080/v1` and set `OPENAI_MODEL` to the alias served by llama.cpp. Local model output is schema-constrained and still subject to evidence review. An optional `TAVILY_API_KEY` adds domain-restricted search. These settings stay server-side. For Node hosting, configure `DATABASE_URL` for PostgreSQL, or mount a persistent directory at `FIRST_GRANT_DATA_DIR` for SQLite. The first database connection creates the app's table.

## Key decisions

An OAuth registration identifies the developer's app at a provider. Its scopes and distribution choices determine what the developer must prepare. Each customer then consents to their own connection. The checklist separates a first test, customer launch, and optional listing, and separates hands-on estimates from provider waiting time. The process view illustrates a per-user connection. The three starter guides walk through registering your own app. Directory research also considers the available Composio-managed path. [Composio's managed registration directory](https://docs.composio.dev/toolkits/managed-auth)

```mermaid
flowchart LR
  Search[Name or website] --> Directory[Search OAuth toolkits and saved providers]
  Directory --> Match{Saved scenario?}
  Match -->|Yes| Store[(Versioned guides)]
  Match -->|No or refresh| Research[Find official documentation]
  Research --> Extract[Capture relevant passages]
  Extract --> Review[Build steps and check evidence]
  Review --> Store
  Store --> Guide[Guide and share link]
  Guide --> Portal[Developer opens provider portal]
```

- **Search coverage.** The December 4, 2026 snapshot contains 687 OAuth toolkits. Composio lists a managed method for 139 and puts 548 in its bring-your-own category. Search reads the bundled catalog instantly. A directory result starts with the exact toolkit ID and its advertised OAuth methods, which distinguishes products sharing a vendor domain. Run `node scripts/sync-oauth-directory.mjs` to refresh the snapshot and rebuild to publish it. [Directory](https://docs.composio.dev/toolkits/managed-auth) · [Public toolkit feed](https://docs.composio.dev/data/toolkits.json)
- **Live research.** Selecting a new toolkit starts a live lookup of its documentation. For free-text requests, the researcher first resolves the provider. The researcher collects relevant passages, then builds a checklist with links to the publisher of each claim. A model, when configured, can draft provider instructions and a separate pass checks them against the passages. The public demo uses key-free extraction. Provider review requirements and wait times stay open where evidence is missing.
- **One guide format.** Three ready providers cover six scenarios. A new guide carries the same fields, including dated sources, owner, prerequisites or actions, completion checks, blockers and unknowns. A new research run produces a new immutable link. Library, process, provider scenarios and sources open in the same shell. Share links use `/?guide=<versionId>`; existing `/g/<versionId>` links redirect to the same saved version. The shadcn task board uses dnd kit for drag and drop. Drag a card by its grip to change its position or status. On a phone, drop it on a status tab to switch columns. The Move menu also changes a task’s status. Task order and progress are saved per guide in the browser, including previously checked tasks. Sharing sends the guide with its sources. Each recipient tracks their own progress. Linear form details also stay in the browser.
- **Deployment.** The Node app supports PostgreSQL and a local SQLite default. The public Sites deployment packages the same React components and research API into a Worker using durable D1 storage. Build the hosted bundle with `npm run build:hosted`. Exercise its real Worker, database, and browser flows with `npm run verify:hosted -- --browser --live` after installing Playwright Chromium. The API streams newline-delimited JSON progress and then the immutable guide ID. Opening a shared guide requires no login.

## Evidence and limits

| Check | Result and consequence |
| --- | --- |
| Drive scope sample | The public discovery document lists both `drive.file` and `drive.readonly` for `files.get`. Google's scope guide classifies them differently. The whole-Drive scenario identifies restricted verification and the server-side assessment condition. [API discovery](https://www.googleapis.com/discovery/v1/apis/drive/v3/rest) · [Scope guide](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) |
| Notion registration | An anonymous request returned 200, then a clean browser reached sign-in. We also cross-checked authorization and listing docs. The 5–10 business days applies to an initial listing response. [Authorization](https://developers.notion.com/guides/authorization/overview) · [Listing review](https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing) |
| Linear setup attempt | The provider's actual JSON Schema rejected a draft name containing “Linear” and accepted the corrected example with a callback. The same validation runs in the app. [Provider schema](https://linear.app/.well-known/oauth-app-manifest.schema.json) |
| Unfamiliar app | A [shared live Asana run](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=3b4771e2-4adc-400b-a368-41e3dbabd0d4) produced five steps and seven evidence passages from two official pages. A regression check guards against treating an internal-use exemption as proof that external distribution needs no review. [Asana OAuth](https://developers.asana.com/docs/oauth) · [Publish your app](https://developers.asana.com/docs/publish-your-app) |
| Directory selection | A fresh Dropbox lookup retrieved its toolkit and provider OAuth instructions, suggested a read-only identity check, and produced a shareable checklist. Reopening Dropbox used the saved version. Separate runs for Trello, 21RISK MCP and Bitwarden distinguished OAuth 1, dynamic registration and service-account access. [Dropbox toolkit](https://docs.composio.dev/toolkits/dropbox) · [Dropbox OAuth guide](https://developers.dropbox.com/oauth-guide) |

The evidence labels distinguish published documentation, observed attempts, editorial estimates, and open questions. The December directory snapshot contains vendor research links for 112 toolkits. For the rest, the agent starts with the individual Composio toolkit. Some providers require a login or block automated reads. Guides identify when independent provider evidence is missing. A developer can enter a specific official documentation URL to investigate further. The agent prepares setup materials. The developer owns credentials, consent, and submissions. The sample runs stop before real credential creation, token exchange and approval.

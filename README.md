# First Grant

First Grant is a dark, single-page shadcn/ui workspace. A developer building an agent can look up a provider, see what changes their launch date, and hand a teammate the exact setup checklist. Try **Google Drive → Read the whole Drive**, then switch to **Read files users pick**. The permission, review path, and next action change together.

[Open the working experience](https://first-grant-oauth-guides.sandycider8.chatgpt.site) · [Source repository](https://github.com/professorvats/first-grant)

## Try the three-minute demo

1. In the sidebar, open **OAuth process** to follow one developer registration through a user’s grant. Open Google Drive and switch between the two file-access scenarios. Open the evidence beside the review estimate.
2. Open Notion and compare direct installation with a Marketplace listing. Switch to Linear to validate a configuration. Try the app name `Acme Linear Assistant`, correct it to `Acme Assistant`, then review the prefilled provider form.
3. Enter an unfamiliar provider name or its official developer website and choose **Research**. Watch the sources arrive, inspect a supported step and an open question, and open the shared guide in a private window. For an ambiguous name, provide the product's website.

## Run locally

Use Node 24 and npm. The app runs with no service keys.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). For a production build, run `npm run build` and `npm start`. Run `npm test` and `npm run typecheck` to check the evidence, scenarios, manifest, and persistence. The Dockerfile packages the Node deployment.

For model-assisted research, copy `.env.example` to `.env.local` and configure a dedicated `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, or an OpenAI-compatible `OPENAI_BASE_URL` with `OPENAI_MODEL`. A local model can use a loopback endpoint. For example, point `OPENAI_BASE_URL` at `http://127.0.0.1:8080/v1` and set `OPENAI_MODEL` to the alias served by llama.cpp. Local model output is schema-constrained and still subject to evidence review. An optional `TAVILY_API_KEY` adds domain-restricted search. These settings stay server-side. For Node hosting, configure `DATABASE_URL` for PostgreSQL, or mount a persistent directory at `FIRST_GRANT_DATA_DIR` for SQLite. The first database connection creates the app's table.

## Key decisions

An OAuth registration identifies the developer's app at a provider. Its scopes and distribution choices determine what the developer must prepare. Each customer then consents to their own connection. Both milestones matter. The checklist separates a first test, customer launch, and optional listing, and separates hands-on estimates from provider waiting time. The process view compares managed and custom registrations, illustrates a per-user connection, and links method-specific checks for Google Drive, Notion, and Linear. Each provider checklist walks through creating your own registration. [Composio's managed registration directory](https://docs.composio.dev/toolkits/managed-auth)

```mermaid
flowchart LR
  Search[Name or website] --> Match{Saved scenario?}
  Match -->|Yes| Store[(Versioned guides)]
  Match -->|No or refresh| Research[Find official documentation]
  Research --> Extract[Capture relevant passages]
  Extract --> Review[Build steps and check evidence]
  Review --> Store
  Store --> Guide[Guide and share link]
  Guide --> Portal[Developer opens provider portal]
```

- **Live research.** The researcher resolves the provider, follows its developer links and documentation indexes, and makes a bounded follow-up for missing evidence. A model, when configured, drafts concrete instructions. A separate pass checks the draft against the captured passages. With no model key, the app constructs steps from those passages and labels the result as extractive. Both modes do live retrieval. The public demo uses the key-free extractive mode. Unknown requirements remain visible.
- **One guide format.** Three ready providers cover six scenarios. A new guide carries the same fields, including dated sources, owner, prerequisites or actions, completion checks, blockers and unknowns. A new research run produces a new immutable link. Library, process, provider scenarios and sources open in the same shell. Share links use `/?guide=<versionId>`; existing `/g/<versionId>` links redirect to the same saved version. Checklist progress and Linear form details stay in the browser.
- **Deployment.** The Node app supports PostgreSQL and a local SQLite default. The public Sites deployment packages the same React components and research API into a Worker using durable D1 storage. Build the hosted bundle with `npm run build:hosted`. Exercise its real Worker, database, and browser flows with `npm run verify:hosted -- --browser --live` after installing Playwright Chromium. The API streams newline-delimited JSON progress and then the immutable guide ID. Opening a shared guide requires no login.

## Evidence and limits

| Check | Result and consequence |
| --- | --- |
| Drive scope sample | The public discovery document lists both `drive.file` and `drive.readonly` for `files.get`. Google's scope guide classifies them differently. The whole-Drive scenario identifies restricted verification and the server-side assessment condition. [API discovery](https://www.googleapis.com/discovery/v1/apis/drive/v3/rest) · [Scope guide](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) |
| Notion registration | An anonymous request returned 200, then a clean browser reached sign-in. We also cross-checked authorization and listing docs. The 5–10 business days applies to an initial listing response. [Authorization](https://developers.notion.com/guides/authorization/overview) · [Listing review](https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing) |
| Linear setup attempt | The provider's actual JSON Schema rejected a draft name containing “Linear” and accepted the corrected example with a callback. The same validation runs in the app. [Provider schema](https://linear.app/.well-known/oauth-app-manifest.schema.json) |
| Unfamiliar app | A [shared live Asana run](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=3b4771e2-4adc-400b-a368-41e3dbabd0d4) produced five steps and seven evidence passages from two official pages. A regression check guards against treating an internal-use exemption as proof that external distribution needs no review. [Asana OAuth](https://developers.asana.com/docs/oauth) · [Publish your app](https://developers.asana.com/docs/publish-your-app) |

The evidence labels distinguish provider documentation, observed attempts, editorial estimates, and open questions. Some sites require a login, block automated reads, or document only first-party sign-in. Supply a specific official docs URL or use the provider's support path when research is inconclusive. No provider registration, customer token exchange, completed approval, or third-party review time was measured. The agent prepares setup materials. The developer owns credentials, consent, and submissions.

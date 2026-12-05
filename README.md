# First Grant

An agent builder needs to know who owns the OAuth app, what a customer must approve, and whether the first connection can happen today. First Grant turns a provider name or official documentation URL into a shareable guide with an owner, next action and blocker for each step.

[Open First Grant](https://first-grant-oauth-guides.sandycider8.chatgpt.site/) · [Source code](https://github.com/professorvats/first-grant)

## Try it

1. Enter an app name or official docs URL and choose **Research app**. Watch the research activity, open a cited passage, then use **Share**. Anyone with that link can read the same guide version.
2. Open **Google Drive** and choose **Check Drive permission**. The check reads Google’s live Drive v3 metadata to verify that `files.get` accepts `drive.file`. The developer still registers the client and tests a user-selected file. [Drive guide](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=drive-picked-v1)
3. Try **Validate app draft** in Linear. Enter your app details, correct any validation errors and review the prefilled form in Linear. Signing in and creating the app are the workspace owner’s steps. [Linear guide](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=linear-private-v1)

## What testing changed

| Case | Evidence and decision |
| --- | --- |
| Managed app by name | An early Todoist guide left permissions for the developer to research. The current guide ties List Labels (`GET /api/v1/labels`) to the provider’s read-only `data:read` scope. [Guide](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=299d4584-b514-4d6c-8ef5-b65bcf35bc35) · [Todoist scope table](https://developer.todoist.com/api/v1/authorization.md) |
| Unfamiliar app by URL | Oura’s docs say a valid token can read the user ID with zero named scopes. Leaving the authorization scope blank requests all available scopes. An early guide missed the 10-user approval threshold, which now appears in the launch task. [Guide](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=ce265954-dc2b-4c54-a337-fc415761150e) · [Oura API docs](https://cloud.ouraring.com/v2/docs) |
| Distribution choice | Notion allows direct installs after setup. Its Marketplace quotes 5–10 business days for an initial response. The guide keeps listing review separate from the time required for a first test. [Marketplace guide](https://first-grant-oauth-guides.sandycider8.chatgpt.site/?guide=notion-marketplace-v2) |

## Scope and limits

Five starter scenarios cover three providers. The searchable snapshot lists 687 OAuth toolkits. New research retrieves public documentation, checks provider identity and extracts cited instructions. Optional model drafting uses those passages. The guide distinguishes documented requirements, planning estimates and observed checks. Unpublished review times stay open.

Task progress is browser-local. Public checks can verify a source, a portal handoff or a draft. An authenticated API read needs a consenting test user. Buffer can prepare and monitor a real test connection in a configured Composio project. No paid account is needed to evaluate the main flow.

## Run locally

With Node 24 and npm, run `npm ci` and `npm run dev`, then open [localhost:3000](http://localhost:3000). The default uses SQLite and needs no API key. The public site uses a Worker and D1.

Run `npm test` and `npm run typecheck`. For the hosted browser suite, run `npm run build:hosted`, `npx playwright install chromium`, then `npm run verify:hosted -- --browser`. Optional model, database and Buffer settings appear in [.env.example](.env.example). The optional [local agent connector](skills/first-grant/SKILL.md) can read a guide and keep project notes on your machine.

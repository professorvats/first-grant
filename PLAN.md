# First Grant

## The decision this product helps someone make

A developer promises a customer, “Our agent will summarize your Google Drive files.” Before giving a launch date, they need to know whether customers will pick files or expect the agent to search the entire Drive. That decision can change the permissions, review process and launch date. First Grant should make that consequence visible while the developer can still change the feature.

The first release serves developers building server-side web agents for external users. It supports a test account and a customer launch as separate milestones. Three ready guides and one genuinely unfamiliar live lookup demonstrate the path to a 100-app library.

### What is being set up?

| Item | Example |
| --- | --- |
| The developer's product | Acme Assistant, which summarizes documents |
| A provider OAuth app | The identity Acme registers at Google, including its redirect URL and the identity users see during consent |
| The integration | Acme's code for getting authorization and using the Drive API to summarize permitted files |
| A user's connection | Maya authorizes Acme. Acme can then make calls within Maya's grant. The next customer authorizes separately. |

With a supported managed registration, a platform such as Composio can supply the OAuth app and manage tokens. Each user still grants access. Developers may want their own registration for branding, custom scopes or separate quota. Offer a managed shortcut only when the directory confirms the specific toolkit and method. The default guide assumes the developer wants their own registration. [Managed OAuth directory](https://docs.composio.dev/toolkits/managed-auth)

## The experience

**1. Find a provider.** The home screen opens with **“Which app should your users connect?”** and a centered, keyboard-accessible name-or-website search. Show three ready guides below it, each with the decision it illustrates. Typing “Google” offers products such as Drive and Gmail, with an accurate **Open guide** or **Research** action on each result. An unmatched name or domain gets an explicit **Research this app** action. If two providers fit the name, show their domains for selection.

**2. Open a useful guide immediately.** Show the provider, the intended feature and the audience above the checklist. Default to a web app with external users and make those assumptions editable. Ask the one question that most changes this provider's route. For Drive, ask “Which files should your agent be able to read?” For Notion, ask “Who should be able to install it?” A user exploring an integration can get an answer before supplying a project name.

**3. Lead with the launch decision.** Put **Next action**, **Hands-on effort**, **External wait**, and **What could delay launch** in the first viewport. Explain difficulty in words, such as “Requires a domain owner and an external review.” For hands-on work, distinguish measured time from an editorial range and say what is already available, such as a deployed callback. For waits, name who is reviewing what and what ends the wait. If the available sources give no estimate, say so and provide the status or support route.

**4. Work through the checklist.** Group steps under **First test**, **Customer launch**, and, where relevant, **Marketplace listing**. Expand the next available task. Each task shows its owner, prerequisite, action, expected result, evidence, and **I'm blocked**. That last action opens one relevant recovery. For example, a developer who needs access beyond chosen Drive files can evaluate the broader permission and its review requirements. Opening a portal leaves the step pending until the developer confirms the outcome.

**5. Prepare a handoff and share.** On Linear, **Prepare app configuration** takes the developer's public details, validates a manifest and offers **Review in Linear**. Elsewhere the agent can draft a scope justification or prepare a list of registration fields. **Share guide** copies a stable link that opens the exact provider, scenario and dated evidence in a fresh browser. Checklist ticks, free-text drafts, callback URLs and developer details stay local. A small **My setups** view can use local history if time permits.

### Sample first view for Notion

| What the developer sees | Example copy |
| --- | --- |
| Intended outcome | Let customers choose Notion pages for Acme Assistant to summarize |
| Next action · You | Choose **Any workspace** when you create the integration. This setting is fixed after creation. |
| First test · Editorial estimate | Budget 30–60 minutes for registration and one test if you already have portal access and a working callback. This is an initial planning estimate to revisit after a timed walkthrough. |
| External wait · Documented | You can start direct authorization once credentials and the callback are configured. Add 5–10 business days for a first response only if you submit a Marketplace listing. |
| I'm blocked · A page is missing | Reopen authorization in the intended workspace and check which pages the user can select and has granted. Retry a read against one deliberately selected test page. |

The two primary actions are **Open Notion developer portal** and **Share guide**. On a phone the next task stays above the evidence and the rest of the checklist. [Notion authorization](https://developers.notion.com/guides/authorization/overview) · [Marketplace review](https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing)

### Ask for details at the moment they matter

| Moment | Ask for | Why |
| --- | --- | --- |
| Lookup | Provider name or website | Identify the API product and official sources |
| Route choice | Intended user action and who will install it | Choose permissions, audience and distribution path |
| Conditional follow-up | A fact that changes the route, e.g. whether restricted data passes through a server or whether a Marketplace listing is wanted | Determine the review and its owner |
| Prepare registration | App display name, developer name, homepage and callback URL where the provider needs them | Produce values the developer can review and use |
| Prepare a review | Only the links and materials the provider requires for this scenario, such as a privacy policy or scope demonstration | Show missing evidence before the developer submits |

Provider credentials and customer tokens belong in the developer's environment. First Grant has no input field for them.

## What our investigation changed

| Guide | What the user should see | Evidence collected during planning |
| --- | --- | --- |
| **Google Drive** | For a file picker, explain the per-file access and write capability of `drive.file`. For a feature that reads all files, `drive.readonly` is restricted. Show verification for an external app unless an exception applies, and the assessment requirement for restricted data handled by a server. Google gives **six weeks** as its restricted-verification estimate. Track hands-on work and assessment scheduling separately. | We fetched the public Drive v3 discovery document and found both scopes on `files.get`. That validates a method/scope relationship. Google's scope guide and verification FAQ establish the classifications and review estimate. [Discovery document](https://www.googleapis.com/discovery/v1/apis/drive/v3/rest) · [Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) · [Restricted review](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) · [Google timing](https://support.google.com/cloud/answer/13463817?hl=en) |
| **Notion** | Ask about installation scope before registration because the choice is fixed at creation. A public integration can start authorizing users once credentials and its callback are configured. Only the optional Marketplace branch shows **5–10 business days to hear back**. | An anonymous request to the developer entry returned HTTP 200. A clean browser running JavaScript then reached the Notion login screen. The authenticated form and successful consent remain unverified. [Developer portal](https://app.notion.com/developers/connections) · [Authorization](https://developers.notion.com/guides/authorization/overview) · [Listing review](https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing) |
| **Linear** | Generate a manifest for a standard OAuth web app, explain validation failures at the field, and let the developer review the prefilled creation form. Set distribution explicitly. | An agent followed the public developer docs and validated a draft locally against Linear's schema. `Acme Linear Assistant` failed the naming rule. `Acme Assistant` with an HTTPS callback passed. Removing the callback from the authorization-code example failed. Form submission and approval remain unverified. [Manifest guide](https://linear.app/developers/oauth-app-manifests) · [Published schema](https://linear.app/.well-known/oauth-app-manifest.schema.json) |

GitHub is a rehearsal case outside the three ready guides. An anonymous visit to its registration entry redirected to sign-in. Its docs distinguish the developer's registration from a customer organization's approval to access its resources. Leave the final live choice to the evaluator. [Registration](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app) · [Organization restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions)

## How an unfamiliar app becomes a guide

Use one web app, one server-side research endpoint, one persistent guide store and the same guide renderer for seeded and live results. A practical stack is Next.js, a hosted search/extraction service such as Tavily, a model with structured output, and hosted Postgres for guide snapshots. Search discovers current pages. The model interprets those pages and decides what evidence is still missing. [Search API](https://docs.tavily.com/documentation/api-reference/endpoint/search) · [Extraction API](https://docs.tavily.com/documentation/api-reference/endpoint/extract)

1. **Resolve identity.** Establish the official site and developer documentation. Confirm that the provider offers delegated OAuth for its API. “Sign in to this product with Google” answers a different question.
2. **Investigate.** Follow official links for registration, scopes, testing, distribution, reviews and timelines. Start with up to six pages and allow one targeted follow-up for a consequential gap. Capture the source URL, section, short supporting excerpt and retrieval time.
3. **Check the claims.** Render steps from structured fields. A second model pass reads the evidence behind each approval, timing and permission claim. The server rejects references to sources the agent never retrieved. Record a setup attempt separately with its input, observed outcome and where it stopped.
4. **Show actual progress.** Stream events as they happen, such as “Opened Linear's manifest schema” or “Found the installation instructions.” A timeout returns supported findings and a retry. When evidence conflicts or no delegated OAuth documentation is found, offer the official contact or accept a developer-docs URL. A failed fetch keeps the relevant requirement unknown.
5. **Save the result.** Store the public guide as a versioned snapshot with provider, scenario, steps, blockers, evidence and timestamps. Label cached results with their check date. A fresh research run gets its own version. Adding a fourth or hundredth provider uses the same format.

Use visible labels with precise meanings. **Tested** means an observed action with a recorded result. **Documented** links to provider evidence. **Estimate** gives the assumptions behind our planning judgment. **Unknown** names what the developer still needs to confirm and how. A reachable settings page proves only reachability.

## A seven-hour build order

| Time | Deliverable and completion check |
| --- | --- |
| 0:00–0:40 | Define the guide format and create a minimal public deployment. A saved sample guide opens from another browser. |
| 0:40–2:10 | Build the live search, extraction and evidence-checking path first. Run a non-seed name and a non-seed domain through it. |
| 2:10–3:20 | Author the three guides with the same format. Verify every consequential approval and timing claim and record the supporting check. |
| 3:20–4:40 | Build searchable lookup, scenario switching, checklist, blocker recovery and sharing. Show a usable next action on mobile and with a keyboard. |
| 4:40–5:25 | Add the Linear manifest action. Exercise a failing draft, its correction and the handoff to Linear. |
| 5:25–6:20 | Run the demo cases on the deployment, including an ambiguous provider, a missing review timeline, an interrupted run and a shared link in a private window. |
| 6:20–7:00 | Finish the public repository and short README. Include setup commands, an environment-variable template, the live URL, evidence samples, decisions and limitations. Check the submitted links signed out. |

If time tightens, cut saved history, custom styling and export formats first. Protect cold live research, the scenario-dependent checklist, the evidence checks and the ability to share.

## The evaluator's three-minute demo

1. **Change the estimate.** Search “Google,” open Drive, select user-picked files, then switch to reading all files. Point to the changed scope, review wait and next task. Open the source supporting the estimate.
2. **Complete a real preparation step.** In Linear, try `Acme Linear Assistant`. Show the actual validation failure, correct the name, and open the prefilled provider handoff. The developer owns sign-in and registration.
3. **Give the evaluator the keyboard.** Ask for a provider outside the library. Show official sources arriving, one supported action, and the most important unknown. Share the guide and reopen it signed out. While a slower lookup runs, open Notion and show when Marketplace review enters the schedule.

The submission is ready when a teammate with only the shared URL can explain what to do first, what can happen today, who could hold up launch, and which statement they should verify before committing to a date.

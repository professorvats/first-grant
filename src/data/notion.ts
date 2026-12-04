import type { Guide, Step } from "../lib/types";
import { documented, estimate, libraryGuide, source, tested } from "./evidence";

const sources = [
  source("public", "Create a public Notion integration", "https://developers.notion.com/guides/connections-and-tokens/public-integrations/overview", "Installation scope", "Installation scope is set once, at creation time"),
  source("portal", "Open the Notion developer portal", "https://app.notion.com/developers/connections", "Anonymous setup attempt", "A clean browser reached the Notion sign-in screen."),
  source("authorization", "Implement Notion authorization", "https://developers.notion.com/guides/authorization/overview", "OAuth integration auth flow set-up", "You can start authorization as soon as you configure the integration’s client credentials and redirect URI"),
  source("marketplace", "List on the Notion Marketplace", "https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing", "Review process and frequently asked questions", "expect to hear back from our team within 5-10 business days via email"),
];

function notionGuide(marketplace: boolean): Guide {
  const steps: Step[] = [
    {
      id: "portal", phase: "First test", owner: "Developer", title: "Open your development workspace",
      action: "Sign in to the developer portal and switch to the workspace that should own this integration. Open Developer connections → New connection.",
      doneWhen: "The intended workspace is active in the portal and you can create a connection.",
      blocker: "If a teammate created the connection and you cannot see it, switch to the original development workspace and ask a connection owner to share management access.",
      evidence: tested("An anonymous browser reached Notion's sign-in screen. The authenticated form was checked against Notion's public instructions.", "portal", "public"),
    },
    {
      id: "scope", phase: "First test", owner: "Developer", title: "Create an OAuth integration for any workspace",
      action: "Enter your connection name and choose OAuth. Under Installable in, choose Any workspace, then register your server callback and create the connection. For a read-only summarizer, choose the read-content capability in Configuration.",
      doneWhen: "The saved connection shows the intended capabilities and a callback URI. Store its credentials in your server's secret manager.",
      blocker: "Selected workspaces is fixed after creation. If customers outside that list need access, create a new connection with Any workspace.",
      evidence: documented("Installation scope and development workspace are fixed at creation. Capabilities are configured afterward.", "public"),
    },
    {
      id: "test", phase: "First test", owner: "Developer", title: "Authorize and read a selected test page",
      action: "Start at the connection's authorization URL. Select one accessible test page. At your callback, validate state, exchange the temporary code on your server, and use the returned grant to retrieve that page.",
      doneWhen: "The signed-in test user can see content from the page they selected.",
      blocker: "For missing content, check which workspace and pages the user selected, confirm the read-content capability, then authorize again with the intended test page.",
      evidence: documented("The user chooses pages during authorization. The server exchanges the returned code for a token.", "authorization", "public"),
    },
    {
      id: "customer", phase: "Customer launch", owner: "Developer", title: "Give a customer the connect action",
      action: "Point your product's Connect Notion button at your public integration's authorization flow. Ask a customer in another workspace to connect and select a page. Keep each grant associated with its authorizing account.",
      doneWhen: "A user from a different workspace can authorize and read the content they selected.",
      blocker: "If authorization works for the developer alone, check the installation scope and that the production callback is registered. Each user goes through authorization.",
      evidence: documented("Direct OAuth installation is available before any optional Marketplace listing.", "authorization", "marketplace"),
    },
  ];
  if (marketplace) {
    steps.push(
      {
        id: "submit-listing", phase: "Marketplace listing", owner: "Developer", title: "Prepare and submit the listing",
        action: "As a connection owner and an owner or admin of the Marketplace profile, open Listings → Connections → Publish a connection. Add the name, category, description, images and logo. Associate the public connection and submit.",
        doneWhen: "Your listing appears in the Submitted section under Listings → Connections.",
        blocker: "If the connection is absent, verify it was created with Any workspace and that you hold both required roles.",
        evidence: documented("Marketplace eligibility requires a public connection and the right roles on both the connection and Marketplace profile.", "marketplace", "public"),
      },
      {
        id: "listing-response", phase: "Marketplace listing", owner: "Provider", title: "Wait for Notion’s first response",
        action: "Notion reviews the submission and emails its decision or requested changes. Check the submission email and the status under Listings → Connections.",
        doneWhen: "The first review outcome has arrived, including a request for changes if applicable.",
        blocker: "The 5–10 business day estimate covers the first reply. Direct OAuth installation can continue while you wait.",
        evidence: documented("The published window is for hearing back. Further edits or another review can extend the time to publication.", "marketplace"),
      },
      {
        id: "listing-outcome", phase: "Marketplace listing", owner: "Developer", title: "Follow up on the review outcome",
        action: "If approved, open the live Marketplace listing. If Notion requests changes, update the submission using its feedback and resubmit for another review.",
        doneWhen: "You have confirmed the live listing or submitted the requested corrections for review.",
        blocker: "You cannot edit a pending submission. Wait for the review decision before changing the listing.",
        evidence: documented("Notion publishes approved listings. The listing owner can address feedback and resubmit after review.", "marketplace"),
      },
    );
  }
  return libraryGuide({
    versionId: marketplace ? "notion-marketplace-v2" : "notion-direct-v1", provider: "Notion", slug: "notion", domain: "notion.com",
    scenarioId: marketplace ? "marketplace" : "direct", scenario: marketplace ? "Publish a Marketplace listing" : "Install directly from my app",
    summary: marketplace ? "Let customers install your public integration directly, then list it in the Notion Marketplace for discovery." : "Let users in any workspace choose the Notion pages your agent can read.",
    difficulty: documented(marketplace ? "Moderate · Prepare a public integration and a separate reviewed listing." : "Straightforward · Choose the right installation scope before creating the connection.", "public", "marketplace"),
    effort: estimate(marketplace ? "1–3 hours for setup and listing preparation with a working callback and existing brand assets." : "30–60 minutes for registration and a test, assuming a working callback and access to the portal."),
    wait: documented(marketplace ? "5–10 business days to hear back about a listing. Publication depends on the review outcome." : "No Marketplace wait for direct installation. Users can authorize once your credentials and redirect URI are configured.", marketplace ? "marketplace" : "authorization"),
    nextAction: "Open the developer portal in the workspace that should own this connection. Choose Any workspace when you register it.",
    steps, sources, unknowns: [marketplace ? "The date of final listing approval depends on reviewer feedback." : "An individual customer's workspace policies or account permissions can affect installation.", "Registration and end-to-end consent require a signed-in account. Our anonymous check stopped at sign-in."],
  });
}

export const notionGuides = [notionGuide(false), notionGuide(true)];

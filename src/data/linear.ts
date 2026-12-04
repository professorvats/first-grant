import type { Guide, Step } from "../lib/types";
import { documented, estimate, libraryGuide, source, tested, unknown } from "./evidence";

const sources = [
  source("manifest", "Linear app manifest and prefilled form", "https://linear.app/developers/oauth-app-manifests", "Distribution and pre-populated OAuth applications", "Whether the app should be available only in the current workspace or installable by other workspaces."),
  source("schema", "Linear's OAuth manifest schema", "https://linear.app/.well-known/oauth-app-manifest.schema.json", "oauth.client_name and oauth.redirect_uris", "User visible name for your application. Must not contain"),
  source("new-app", "Open Linear's app creation form", "https://linear.app/settings/api/applications/new", "Setup entry", "Linear documents this workspace-independent app creation URL."),
  source("oauth", "Linear OAuth authentication", "https://linear.app/developers/oauth-2-0-authentication", "Authorization code and refresh tokens", "Exchange the refresh token for a new token pair."),
  source("directory", "Linear integration directory", "https://linear.app/developers/integration-directory", "Submit your integration", "Submit assets to integrations@linear.app"),
];

function linearGuide(isPublic: boolean): Guide {
  const steps: Step[] = [
    {
      id: "prepare", phase: "First test", owner: "Agent", title: "Prepare and validate the app manifest",
      action: "Use the configuration form on this page. Enter the name users should see, your developer name, homepage and exact callback. Check the manifest, then review the prefilled registration in Linear.",
      doneWhen: "Your draft passes the published schema and the Review in Linear link is available.",
      blocker: "Use a display name such as Acme Assistant. Linear rejects its own name and URL text inside the client name. Enter a complete HTTP or HTTPS callback.",
      evidence: tested("A draft called Acme Linear Assistant failed the official schema. Changing the name to Acme Assistant passed. Removing the callback failed the authorization-code case.", "schema", "manifest"),
    },
    {
      id: "register", phase: "First test", owner: "Developer", title: "Review and create the application in Linear",
      action: "Open the prefilled form, sign in to the workspace that should own the app, and review each value. Save the application. Store the client credentials in your backend's secret manager.",
      doneWhen: "The saved app in Linear has the correct name, callback and distribution, and your server can access its credentials.",
      blocker: "If you cannot manage app settings, ask a workspace admin to open the registration link and create it in the intended workspace.",
      evidence: documented("The prefilled URL opens Linear's creation page for human review. The registration takes place in Linear.", "manifest", "new-app", "oauth"),
    },
    {
      id: "test", phase: "First test", owner: "Developer", title: "Test the read-only user grant",
      action: "Start authorization with the user actor, read scope, registered redirect URI and a generated state value. Check state on return, exchange the code on your server and read issue data as the authorizing test user.",
      doneWhen: "The test user's accessible issue is visible in your app and the refresh token is stored for renewal.",
      blocker: "If Linear rejects the code exchange, verify that the callback exactly matches registration and the original request. Restart authorization for a fresh code.",
      evidence: documented("Authorization-code grants return a token pair. Scopes are requested during authorization.", "oauth", "manifest"),
    },
  ];
  steps.push(isPublic ? {
    id: "external-launch", phase: "Customer launch", owner: "Developer", title: "Test a second workspace",
    action: "Confirm the saved distribution is public. Give the connect link to a user in a second workspace and verify a read of an issue they can access. This guide covers an ordinary user-authorized OAuth application.",
    doneWhen: "A user in another workspace can authorize, your product can read their test data, and their grant remains separate.",
    blocker: "If installation fails, confirm the public distribution setting and the customer's permission to install apps. Directory discovery has a separate submission process. For a native Linear agent, consult Linear's agent-specific distribution guide.",
    evidence: documented("Public distribution allows installation in other workspaces. Directory submission is a separate documented workflow.", "manifest", "directory"),
  } : {
    id: "workspace-launch", phase: "Customer launch", owner: "Developer", title: "Roll out to your own workspace",
    action: "Keep distribution private and let another intended user in this workspace connect. Exercise token renewal using the returned expiry and refresh token.",
    doneWhen: "A second internal user can connect and keep using the integration after the first access token is renewed.",
    blocker: "Private distribution limits installation to your current workspace. If customers need to install it externally, open the customer-workspace setup option.",
    evidence: documented("Private distribution is workspace-specific. Linear documents token renewal for authorization-code grants.", "manifest", "oauth"),
  });
  return libraryGuide({
    versionId: isPublic ? "linear-public-v1" : "linear-private-v1", provider: "Linear", slug: "linear", domain: "linear.app",
    scenarioId: isPublic ? "public" : "private", scenario: isPublic ? "Install in customer workspaces" : "Test in my workspace",
    summary: isPublic ? "Prepare a public OAuth app for users to connect their own Linear workspaces." : "Configure a private OAuth app that reads issues for users in your own Linear workspace.",
    difficulty: documented(isPublic ? "Moderate · Validate the manifest, then confirm a second workspace can install." : "Straightforward · Validate the manifest locally and register it in your workspace.", "manifest", "oauth"),
    effort: estimate(isPublic ? "1–2 hours for registration and a second-workspace test with a working callback and a test customer." : "30–60 minutes for registration and a first test with a working callback and workspace access."),
    wait: unknown(isPublic ? "No public review estimate found for this OAuth distribution route. Confirm any account-specific gate in Linear before setting a customer date." : "No private-registration review timeline found. Confirm availability when you save the app in your workspace.", "manifest", "oauth"),
    nextAction: "Prepare the app manifest with your display name and callback, then open it in Linear.",
    steps, sources: isPublic ? sources : sources.filter((item) => item.id !== "directory"),
    unknowns: ["We validated local configuration against the public schema. A signed-in workspace owner still needs to confirm creation, installation, and actual consent."],
  });
}

export const linearGuides = [linearGuide(false), linearGuide(true)];

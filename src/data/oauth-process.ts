// Read from the public toolkit pages' method-level composioManagedAuthSchemes field.
// The toolkit-wide availability badge only says that at least one method is managed.
export const methodCheckDate = "2026-12-04";
export const oauthDocs = {
  directory: "https://docs.composio.dev/toolkits/managed-auth",
  ownership:
    "https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app",
  auth: "https://docs.composio.dev/docs/authentication",
  connect:
    "https://docs.composio.dev/docs/authentication/manually-authenticating",
  customTools:
    "https://docs.composio.dev/docs/authentication/managed-auth-for-custom-tools",
  accounts:
    "https://docs.composio.dev/docs/auth-configuration/connected-accounts",
  revoke:
    "https://docs.composio.dev/reference/api-reference/connected-accounts/postConnectedAccountsByNanoidRevoke",
  slack: "https://docs.composio.dev/toolkits/managed-auth#slack-managed-apps",
  notionListing:
    "https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing",
} as const;

export type ToolkitRegistration = {
  name: string;
  slug: string;
  toolkitUrl: string;
  managedSchemes: readonly string[];
  otherSchemes: readonly string[];
  scopeNote: string;
};

export const toolkitRegistration: Readonly<
  Record<string, ToolkitRegistration>
> = {
  "google-drive": {
    name: "Google Drive",
    slug: "googledrive",
    toolkitUrl: "https://docs.composio.dev/toolkits/googledrive",
    managedSchemes: ["OAUTH2"],
    otherSchemes: ["S2S_OAUTH2"],
    scopeNote:
      "The default config requests full Drive access and userinfo.email. If users pick files individually, check whether the config can request drive.file for your feature.",
  },
  notion: {
    name: "Notion",
    slug: "notion",
    toolkitUrl: "https://docs.composio.dev/toolkits/notion",
    managedSchemes: ["OAUTH2"],
    otherSchemes: ["API_KEY"],
    scopeNote:
      "Notion combines integration capabilities with the pages a person chooses during consent. A private workspace integration secret follows a separate API-key flow.",
  },
  linear: {
    name: "Linear",
    slug: "linear",
    toolkitUrl: "https://docs.composio.dev/toolkits/linear",
    managedSchemes: ["OAUTH2"],
    otherSchemes: ["API_KEY"],
    scopeNote:
      "Check the default read, write, issues:create and comments:create scopes against the actions your agent needs. Personal API keys use a separate connection flow.",
  },
};

export const connectionSteps = [
  {
    actor: "Developer",
    title: "Identify the person in your own app",
    body: "Look up Maya’s stable internal user ID from her signed-in session. Create a Composio session for that ID. If you registered a custom app, pass its auth config ID for the selected toolkit.",
  },
  {
    actor: "Backend or agent",
    title: "Start a connection for that user",
    body: "From your backend, call session.authorize('notion') and show Maya the returned Connect Link. An agent using in-chat authentication can present the same handoff when its session needs a connection.",
  },
  {
    actor: "End user",
    title: "Approve the requested access",
    body: "Maya opens the link, signs in at Notion and selects the workspace pages she wants to share. She decides whether to grant access. A workspace policy can require an administrator’s help.",
  },
  {
    actor: "Provider & Composio",
    title: "Exchange the code and save the grant",
    body: "Notion redirects the authorization code to the registered OAuth callback. Composio handles the exchange and stores the connected-account credentials against Maya’s user ID. A separate application return URL can bring her back to your UI.",
  },
  {
    actor: "Developer",
    title: "Confirm ACTIVE and run one read",
    body: "Check the connection on your server for the same user, toolkit and account. Only after it becomes ACTIVE, read one page that Maya selected. Verify its contents against her test page.",
  },
] as const;

export const accountStates = [
  {
    state: "ACTIVE",
    title: "Use the connection",
    body: "Keep tool calls scoped to the signed-in user and intended connected account. For a user with two accounts, select the right connection. Composio supplies the credential to the provider request.",
  },
  {
    state: "EXPIRED",
    title: "Ask the user to reconnect",
    body: "Composio refreshes tokens where the provider supports it. If a refresh grant expires or is revoked, pause those tool calls and issue a fresh Connect Link to the same user.",
  },
  {
    state: "INACTIVE",
    title: "Pause access",
    body: "Disabling the connected account stops tool execution through Composio. Re-enable it when the user wants to resume and the authorization is still valid.",
  },
  {
    state: "REVOKED",
    title: "Withdraw access",
    body: "On a disconnect request, call connectedAccounts.revoke for that account. Upstream revocation is best effort. Check which tokens were revoked. If unsupported, direct the user to the provider’s app-access settings. Delete the Composio record separately if required.",
  },
] as const;

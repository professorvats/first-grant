/** Product identity and auth capabilities reported by Composio's directory. */
export interface DirectoryResearchTarget {
  slug: string;
  name: string;
  mode: "managed" | "custom";
  oauthMethods: string[];
  managedMethods: string[];
  toolkitUrl: string;
  providerUrl?: string;
}

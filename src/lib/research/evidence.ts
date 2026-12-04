import type { Source } from "../types";
import type { Doc } from "./document";
import { clean } from "./document";

type Rule = {
  kind: string;
  content: RegExp;
  context?: RegExp;
  prefer?: RegExp;
};
const rules: Rule[] = [
  {
    kind: "api-key",
    content: /API keys? (?:is|are) (?:also )?required when using OAuth|(?:still need|must|also need) to (?:create|generate|supply) an? API key.{0,60}(?:requests|OAuth)/i,
  },
  {
    kind: "admin",
    content: /(?:workspace|organization|tenant)s?.{0,85}(?:restrict app install|enable admin approval|only allow.{0,35}app)|(?:administrators?|admins?|owners?).{0,50}(?:approv.{0,15}installation|must approve|can provide authorization)/i,
    prefer: /restrict app install|enable admin approval/i,
  },
  {
    kind: "pilot",
    content: /(?:unlisted|private distribution).{0,130}(?:pilot|early customers|testing)|(?:pilot|early customers).{0,80}unlisted/i,
  },
  {
    kind: "commercial",
    content: /commercial.{0,110}(?:marketplace|submit|review)|marketplace.{0,85}commercial distribution/i,
    prefer: /should be submitted|must|only appropriate/i,
  },
  {
    kind: "unsupported",
    content:
      /(?:API|we|this platform|this service) (?:does not|doesn.t|do not|don.t|cannot|can.t) (?:currently )?(?:support|offer|provide) (?:third.party )?OAuth|OAuth(?: 2(?:\.0)?)? (?:is (?:currently )?(?:not supported|unavailable)|isn.t supported)/i,
  },
  {
    kind: "other-auth",
    content:
      /only (?:supports?|accepts?) (?:personal access tokens?|api keys?)|(?:authenticate|authorization) (?:your )?(?:API )?requests.{0,45}(?:API key|personal access token)/i,
  },
  {
    kind: "authorization",
    content: /\b(?:oauth(?: 2(?:\.0)?)?|authorization code)\b/i,
    context: /\b(?:user|client|app|access)\b/i,
    prefer: /on behalf|grant.*access|authorize.*app|access.*user|third.party/i,
  },
  {
    kind: "registration",
    content:
      /(?:creat(?:e|ing)|register(?:ing)?|set up|configur(?:e|ing)|manage)\s+(?:(?:an?|your|their|the|new|public|third.party|external|OAuth|2\.0|web|client)\s+){0,6}(?:applications?|apps?|clients?)\b|(?:apps|applications) can be (?:created|registered)|(?:developer console|developer portal).{0,45}(?:register|create new app)/i,
    prefer:
      /developer (console|portal)|click|navigate|dashboard|settings|visit|open/i,
  },
  {
    kind: "redirect",
    content: /redirect[ _-](?:uris?|urls?)|callback[ _-](?:uri|url|address)/i,
    prefer: /\b(?:must|matches|match|add|specify|register|enter|configure)\b/i,
  },
  {
    kind: "permissions",
    content: /\bscopes?\b/i,
    context: /(?:request(?:ed|ing)?|select|choose|permission)[^.!?]{0,55}\bscopes?\b|\bscopes?\b[^.!?]{0,80}\b(?:grants?|permissions?|requested|required|needs|delimited)\b/i,
    prefer: /least|hierarchical|request only|only need specific|requested scopes|permissions your app needs/i,
  },
  {
    kind: "pkce",
    content:
      /\b(?:PKCE|proof key for code exchange)\b[^.!?]{0,60}\b(?:required|recommended|mandatory)\b|\b(?:must use|should use|recommend(?:s|ed)?|requires?)\b[^.!?]{0,65}\b(?:PKCE|proof key for code exchange)\b/i,
    prefer: /required for|recommend.{0,35}(?:new|web|PKCE)|must use/i,
  },
  {
    kind: "consent",
    content:
      /\busers? (?:can |will |must |may |then |choose to )*(?:approv|authoriz|grant |consent|reviews? (?:the |your )?(?:requested )?permissions)|(?:direct|redirect|send|prompt|ask)(?:s|ed)? (?:the |your )?(?:end )?users? [^.!?]{0,110}(?:authoriz|consent|permission|approv)|(?:authorization|consent) (?:endpoint|screen|page|dialog)[^.!?]{0,100}(?:user|approv|consent|redirect)/i,
    prefer: /authorization (?:page|endpoint)|grant permissions?|consent screen|redirects? the user/i,
  },
  {
    kind: "exchange",
    content:
      /exchang(?:e|es|ed|ing) (?:the |an? |your |this )?(?:authorization |auth )?code (?:for|to (?:get|obtain)) (?:(?:an? |the )?token\b|[^.!?]{0,55}\baccess (?:and refresh )?tokens?)|(?:authorization code|\bcode\b)[^.!?]{0,120}exchang(?:e|ed) (?:it )?for (?:an? |the )?(?:access )?token/i,
    prefer: /token endpoint|POST request|token URL|oauth\/token/i,
  },
  {
    kind: "test",
    content:
      /(?:access.token|bearer token|authorization header)[^.!?]{0,120}(?:API calls?|(?:API|resource) requests?|when making requests|call the API)|(?:make|send|authenticate) [^.!?]{0,50}(?:API )?requests?[^.!?]{0,90}(?:access.token|bearer token|authorization header)|(?:list|check|retrieve) [^.!?]{0,45}scopes[^.!?]{0,60}(?:access token|bearer token)/i,
    prefer: /https:\/\/|Authorization(?: header|: Bearer)|on the user.s behalf/i,
  },
  {
    kind: "review",
    content:
      /submit(?:ting)? (?:your |the |an? )?(?:oauth )?app(?:lication)? (?:for|to)|submit for review|without submitting it for review|app(?:lication)? review|(?:approv(?:al|ed)|submit|review).{0,80}(?:public|distribution|marketplace|launch|production)|(?:marketplace|public|distribution|production).{0,70}(?:review|approv|submit)/i,
    prefer: /submit|public|require|developer/i,
  },
  {
    kind: "wait",
    content:
      /(?:\d+|one|two|three|four|five|six|seven|several|few)\s*(?:[-–]\s*\d+\s*)?(?:(?:business|working|calendar)\s+)?(?:days?|weeks?|hours?)/i,
    context:
      /app(?:lication)? review|(?:review|approval|submission|verification|listing|hear back).{0,100}(?:day|week|hour)|(?:day|week|hour).{0,100}(?:review|approval|submission|verification)/i,
    prefer: /review|hear back|submission|approval|verification/i,
  },
];

// A device, native or machine-to-machine sub-guide can sit inside the same OAuth page.
const differentFlow = /password (?:grant|flow)|resource.owner.password.credentials|device (?:authorization|code|grant|flow|login)|QR[- ]code|native (?:app|client)|(?:mobile|desktop) (?:app|client)|client.credentials (?:grant|flow)|implicit (?:grant|flow)|custom URL schemes|loopback address|out.of.band authentication|game launch/i;

export type Fact = Source & { kind: string };
export const userLimitBeforeApproval = /(?:limited to|up to)\s+\d[\d,]*\s+(?:(?:test|external|active)\s+)?users?\s+before\s+(?:requiring|.*?needs?|.*?must (?:get|obtain))\s+approval/i;
function pieces(block: string) {
  if (block.length <= 320) return [block];
  return block
    .split(/(?<=[.!?])\s+(?=[A-Z(])/)
    .filter((s) => s.length >= 24 && s.length <= 1000);
}

export function collectEvidence(pages: Doc[], checkedAt: string): Fact[] {
  const eligible = pages.filter(
    (page) =>
      !/(?:llms(?:-full)?\.txt|\/(?:resources|blog|customers)\/)/i.test(
        new URL(page.url).pathname,
      ) && !/(sign in|not found|access denied|404)/i.test(page.title),
  );
  const facts: Fact[] = [];
  const manuals = new Set(pages.flatMap(page => page.links.filter(l => l.currentManual).map(l => l.url)));
  const sourceIds = new Map<string, string>();
  for (const rule of rules) {
    const choices: {
      page: Doc;
      heading: string;
      anchor?: string;
      text: string;
      score: number;
    }[] = [];
    for (const page of eligible) {
      const endpoint = new URL(page.url);
      const pageContext = page.title + " " + endpoint.pathname;
      if (!/oauth|authoriz|authenticat|developer|api|app/i.test(pageContext))
        continue;
      for (const block of page.blocks) {
        const section = page.title + " / " + (block.sectionPath ?? block.heading);
        if (/table of contents/i.test(section) || differentFlow.test(section)) continue;
        for (const sentence of pieces(block.text)) {
          const text = clean(sentence);
          if (
            text.length > 750 ||
            text.length < 28 ||
            /\{\s*"|[<>{}]{2}|^(?:curl |https?:|OAuth Reference)/i.test(
              text,
            )
          )
            continue;
          if (rule.kind === "registration" && /application[ -]password/i.test(text)) continue;
          if (rule.kind === "review" || rule.kind === "wait") {
            if (/submit (?:data|content|feedback|a form|a request)|submit.{0,30}nonce/i.test(text)) continue;
            if (/vendor.agreement|plugin.guidelines|theme.review/i.test(pageContext) &&
              !/oauth|third.party app|developer app|client registration/i.test(text)) continue;
          }
          const identityRead = rule.kind === "test" &&
            /(?:\/me\b|\/(?:accounts|users)\/verify_credentials\b|GET\s+\/(?:v\d+\/)?(?:users?\/me|me|profile)\b)/i.test(text) &&
            !/revoke|delete|remove|deactivat|client.credentials|\b(?:POST|PUT|DELETE|PATCH)\b/i.test(text);
          const approval = rule.kind === "consent" && /\b(?:user|you)(?:'ll| will)? (?:then )?(?:approves?|authorizes?|grants?) (?:your |the |access)/i.test(text);
          const recommended = rule.kind === "pkce" && /PKCE.*recommend/i.test(block.heading) &&
            /method.{0,40}recommends|recommend.{0,35}(?:authorization code|PKCE)/i.test(text) && !/implicit/i.test(text);
          const tokenPost = rule.kind === "exchange" && /\bPOST\b/i.test(text) &&
            /(?:https:\/\/[\w.-]+\.[a-z]+)?\/[\w./-]*\/(?:access_)?token\b/i.test(text) &&
            /authorization code|access.token|form-urlencoded/i.test(text) && !/refresh|revoke|introspect/i.test(text);
          const createClient = rule.kind === "registration" &&
            /\bPOST\s+(?:https:\/\/[\w.-]+)?\/[\w./-]*\/(?:apps|clients|applications|register)\b/i.test(text) &&
            /register|creat|client.id/i.test(text);
          const authorizeUser = rule.kind === "consent" && /GET\s+\/[\w./-]*authorize\b/i.test(text) && /user|browser/i.test(text);
          const userCap = rule.kind === "review" && userLimitBeforeApproval.test(text);
          if ((!rule.content.test(text) && !identityRead && !approval && !recommended && !tokenPost && !createClient && !authorizeUser && !userCap) || differentFlow.test(text)) continue;
          if (rule.kind === "consent" && /on supported mobile devices|universal link/i.test(section + " " + text)) continue;
          if (/https?:\/\/[\w-]+(?:\/|\s|$)/i.test(text)) continue;
          if (
            rule.kind === "test" &&
            /refresh(?:ing)? (?:expired )?(?:access )?tokens?|token expir(?:y|ation)/i.test(section)
          ) continue;
          if (
            rule.kind === "pkce" &&
            /(?:PKCE|proof key)[^.!?]{0,50}(?:not (?:required|supported|recommended)|unsupported)|(?:do not|cannot|does not|never) (?:require|use|support|recommend) PKCE/i.test(text)
          ) continue;
          if (
            rule.kind === "wait" &&
            /(?:days?|weeks?|hours?) (?:in which )?to (?:apply|submit|reapply|respond|file)|(?:apply|submit|reapply) within|before (?:your|the) .{0,35}(?:expires?|deadline)|must .{0,30}within/i.test(
              text,
            )
          )
            continue;
          if (
            /^(?:for example|as an example|imagine|suppose)\b/i.test(text) ||
            /sample app|example (?:application|workflow|configuration)/i.test(
              block.heading,
            )
          )
            continue;
          if (
            (rule.kind === "unsupported" || rule.kind === "other-auth") &&
            /sample|example|if (?:your |a |the )?(?:API|app|service)/i.test(
              text,
            )
          )
            continue;
          if (
            rule.kind === "unsupported" &&
            /(?:oauth.{0,15})(?:client credentials|device flow|implicit|password grant)|on.mobile|previously|used to/i.test(
              text,
            )
          )
            continue;
          const context = block.heading + " " + text;
          if (rule.context && !rule.context.test(context)) continue;
          // OAuth used as this vendor's sign-in mechanism does not establish provider OAuth.
          if (
            /sign in (?:to|with) (?:your )?(?:google|github|microsoft)|identity provider.{0,50}sso|third.party oauth providers/i.test(
              context,
            )
          )
            continue;
          if (
            rule.kind === "registration" &&
            /\b(?:create a link|callback|redirect[ _-]uri|example, you could|http 201)\b/i.test(
              text,
            ) &&
            !/register (?:your|an?) app/i.test(text)
          )
            continue;
          let score = /oauth|authoriz/.test(pageContext.toLowerCase()) ? 3 : 0;
          if (userCap) score += 22;
          if (approval && /redirect/i.test(text)) score += 8;
          if (identityRead) score += 18;
          if (createClient || authorizeUser || tokenPost) score += 22;
          if (manuals.has(page.url)) score += 6;
          if (recommended) score += 8;
          if (rule.kind === "registration" && /first step|register (?:an?|your) application (?:on|at|in)/i.test(text)) score += 12;
          if (rule.prefer?.test(text)) score += 5;
          if (rule.content.test(block.heading)) score += 2;
          if (
            /troubleshoot|forbidden|error|localhost|native apps|legacy|deprecat|postman|best practices/i.test(
              block.heading + " " + page.title,
            )
          )
            score -= 6;
          if (
            rule.kind === "registration" &&
            /developer (?:console|portal)|app (?:management )?console|dashboard/.test(
              text.toLowerCase(),
            )
          )
            score += 4;
          if (
            rule.kind === "review" &&
            /optional|not required|only need|without submitting/i.test(text)
          )
            score += 4;
          if (text.endsWith(":")) score -= 2;
          if (text.length > 65 && text.length <= 255) score += 2;
          if (text.length > 350 || /deprecat|legacy|historical/i.test(context))
            score -= 4;
          if (rule.kind === "pkce" && /recommend.{0,35}(?:client.secret|step \d)/i.test(text)) score -= 12;
          if (
            /\bFAQ\b|tutorial|sample/i.test(page.title) &&
            rule.kind !== "wait"
          )
            score--;
          choices.push({ page, heading: block.heading, anchor: block.anchor, text, score });
        }
      }
    }
    const best = choices.sort(
      (a, b) => b.score - a.score || a.text.length - b.text.length,
    )[0];
    if (best) {
      const citation = new URL(best.page.url);
      if (best.anchor) citation.hash = best.anchor;
      // The same passage can support multiple instructions. Give it one citation.
      const key = JSON.stringify([citation.href, best.heading, best.text]);
      const id = sourceIds.get(key) ?? "src-" + (sourceIds.size + 1);
      sourceIds.set(key, id);
      facts.push({
        id,
        kind: rule.kind,
        title: best.page.title,
        url: citation.href,
        section: best.heading,
        excerpt:
          best.text.length > 420 ? best.text.slice(0, 417) + "…" : best.text,
        checkedAt,
      });
    }
  }
  return facts;
}

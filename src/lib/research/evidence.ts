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
      /(?:creat(?:e|ing)|register(?:ing)?|set up|configur(?:e|ing))\s+(?:(?:an?|your|their|the|new|public|third.party|external|OAuth|2\.0|web|client)\s+){0,6}(?:applications?|apps?|clients?)\b|(?:apps|applications) can be (?:created|registered)|(?:developer console|developer portal).{0,45}(?:register|create new app)/i,
    prefer:
      /developer (console|portal)|click|navigate|dashboard|settings|visit|open/i,
  },
  {
    kind: "redirect",
    content: /redirect (?:uri|url)|callback (?:uri|url)/i,
    prefer: /must|match|add|specify|register|enter|configure/i,
  },
  {
    kind: "permissions",
    content: /\bscopes?\b/i,
    prefer: /permission|access|request|select|least/i,
  },
  {
    kind: "consent",
    content:
      /authoriz(?:e|ation) (?:url|endpoint|page|screen|request)|(?:user|users|resource owner).{0,70}(?:consent|grant|authoriz)/i,
    prefer: /user|consent|redirect/i,
  },
  {
    kind: "test",
    content:
      /test (?:user|workspace|account|mode|organization)|development (?:mode|status)|sandbox|exchange.{0,45}(?:authorization|auth) code/i,
    prefer: /oauth|user|app|token/i,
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

export type Fact = Source & { kind: string };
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
  const used = new Set<string>();
  for (const rule of rules) {
    const choices: {
      page: Doc;
      heading: string;
      text: string;
      score: number;
    }[] = [];
    for (const page of eligible) {
      const endpoint = new URL(page.url);
      const pageContext = page.title + " " + endpoint.pathname;
      if (!/oauth|authoriz|authenticat|developer|api|app/i.test(pageContext))
        continue;
      for (const block of page.blocks) {
        for (const sentence of pieces(block.text)) {
          const text = clean(sentence);
          if (
            text.length > 750 ||
            text.length < 28 ||
            used.has(text) ||
            /\{\s*"|[<>{}]{2}|^(?:curl |https?:|GET |POST |OAuth Reference)/i.test(
              text,
            )
          )
            continue;
          if (!rule.content.test(text)) continue;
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
            /\b(?:create a link|callback|redirect uri|example, you could|http 201)\b/i.test(
              text,
            ) &&
            !/register (?:your|an?) app/i.test(text)
          )
            continue;
          let score = /oauth|authoriz/.test(pageContext.toLowerCase()) ? 3 : 0;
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
          if (
            /\bFAQ\b|tutorial|sample/i.test(page.title) &&
            rule.kind !== "wait"
          )
            score--;
          choices.push({ page, heading: block.heading, text, score });
        }
      }
    }
    const best = choices.sort(
      (a, b) => b.score - a.score || a.text.length - b.text.length,
    )[0];
    if (best) {
      used.add(best.text);
      facts.push({
        id: "src-" + (facts.length + 1),
        kind: rule.kind,
        title: best.page.title,
        url: best.page.url,
        section: best.heading,
        excerpt:
          best.text.length > 420 ? best.text.slice(0, 417) + "…" : best.text,
        checkedAt,
      });
    }
  }
  return facts;
}

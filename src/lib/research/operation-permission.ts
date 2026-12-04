import { z } from "zod";
import type { Doc } from "./document";
import type { Guide, Source, Step } from "../types";

const security = z.array(z.record(z.string(), z.array(z.string())));
const operationSchema = z.object({
  summary: z.string(), description: z.string().optional(),
  operationId: z.string().optional(), tags: z.array(z.string()).default([]),
  security: security.optional(), deprecated: z.boolean().optional(),
});
const specSchema = z.object({
  openapi: z.string(), info: z.object({ title: z.string(), description: z.string().optional() }),
  paths: z.record(z.string(), z.object({ get: z.unknown().optional() })),
  tags: z.array(z.object({ name: z.string(), description: z.string().optional() })).default([]),
  security: security.optional(),
  components: z.object({ securitySchemes: z.record(z.string(), z.unknown()).optional() }).optional(),
});
const codeFlow = z.object({ type: z.literal("oauth2"), flows: z.object({
  authorizationCode: z.object({ scopes: z.record(z.string(), z.string()) }),
}) });
const scopeToken = /^[A-Za-z0-9][A-Za-z0-9_:./-]{0,180}$/;
type Read = z.infer<typeof operationSchema> & { path: string };
type Spec = z.infer<typeof specSchema>;

export function indexApiSpec(raw: unknown) {
  const parsed = specSchema.safeParse(raw);
  if (!parsed.success) return;
  const spec = parsed.data;
  const reads: Read[] = [];
  for (const [path, route] of Object.entries(spec.paths)) {
    if (!/^\/[\w./~-]+$/.test(path)) continue;
    const op = operationSchema.safeParse(route.get);
    if (op.success && !op.data.deprecated) reads.push({ ...op.data, path });
  }
  return { title: spec.info.title, intro: spec.info.description ?? "", reads,
    tags: spec.tags, security: spec.security, schemes: spec.components?.securitySchemes ?? {} };
}
type Index = NonNullable<ReturnType<typeof indexApiSpec>>;
type Citation = Pick<Source, "url" | "section" | "excerpt">;
export type FirstRead = {
  path: string;
  scopes: string[];
  field?: string;
  endpoint: Citation;
  permission: Citation;
  consentDefault?: Citation;
  userAgent?: boolean;
};

function operationName(title: string) {
  return title.toLowerCase().replace(/^(?:list|get|retrieve)\s+(?:all\s+)?/, "").trim();
}

function selectRead(api: Index, title?: string, testExcerpt = "") {
  if (title) {
    const matches = api.reads.filter(r => operationName(r.summary) === operationName(title));
    if (matches.length === 1) return matches[0];
    return;
  }
  // Follow the provider's example. A nearby endpoint in a different chapter is not a first-call recommendation.
  const example = /(?:make your first api call|first api request)[^\n]{0,60}\n(?:[^\n]*\n){0,3}?[^\n]*?\bGET\s+(?:https:\/\/[\w.-]+)?(\/[\w./~-]+)/i.exec(api.intro)?.[1];
  const cited = /\bGET\s+(?:https:\/\/[\w.-]+)?(\/[\w./~-]+)/i.exec(testExcerpt)?.[1];
  return api.reads.find(r => r.path === (example ?? cited));
}

function sourceUrls(page: Doc, pages: Doc[], read: Read, tagIndex: number) {
  const wrapper = pages.find(p => p.specUrl === page.url)?.url;
  const tag = read.tags[0];
  const tagAnchor = tag ? "tag/" + encodeURIComponent(tag.replace(/\s+/g, "-")) : "";
  const pointer = read.path.replaceAll("~", "~0").replaceAll("/", "~1");
  return {
    endpoint: wrapper && tagAnchor && read.operationId ? wrapper + "#" + tagAnchor + "/operation/" + encodeURIComponent(read.operationId) :
      page.url + "#/paths/" + pointer + "/get",
    tag: wrapper && tagAnchor ? wrapper + "#" + tagAnchor : page.url + "#/tags/" + tagIndex + "/description",
  };
}

function requiredScopes(api: Index, requirements: Spec["security"]) {
  // An operation can override the root with [] or offer alternative grants. Only a single,
  // fully declared OAuth requirement establishes the named scopes for this flow.
  if (!requirements?.length || requirements.some(s => !Object.keys(s).length)) return;
  const oauth = requirements.filter(r => Object.keys(r).some(k => codeFlow.safeParse(api.schemes[k]).success));
  if (oauth.length !== 1 || Object.keys(oauth[0]).length !== 1) return;
  const [key, names] = Object.entries(oauth[0])[0];
  const scheme = codeFlow.parse(api.schemes[key]);
  if (names.length && names.every(n => scopeToken.test(n) && Object.hasOwn(scheme.flows.authorizationCode.scopes, n))) return names;
}

function readScopeRow(api: Index, read: Read) {
  const resource = read.path.split("/").at(-1)!;
  // Resource-level scope definitions only support a simple collection read. Endpoint
  // exceptions, subresources and privileged actions need their own evidence.
  if (!/^[a-z]+$/.test(resource) || operationName(read.summary) !== resource ||
      !/(?:get|list|retrieve)(?:s)? all\b/i.test(read.description ?? "") ||
      /\bscope\b|\bpermission\b|\badmin\b|\bexcept\b|\brequires?\b/i.test(read.description ?? "")) return;
  const matches = api.tags.flatMap((tag, index) => {
    if (!/oauth|authoriz|permission/i.test(tag.name)) return [];
    return (tag.description ?? "").split("\n").flatMap(line => {
      const cells = line.split("|").map(s => s.trim().replaceAll("`", ""));
      if (cells.length !== 4 || !scopeToken.test(cells[1]) || !/^Grants read.only access to\b/i.test(cells[2]) ||
          !new RegExp("\\b" + resource + "\\b", "i").test(cells[2]) ||
          /\b(?:except|unless|only if|requires?|write|modify)\b/i.test(cells[2])) return [];
      return [{ name: cells[1], text: cells[2], index, tag: tag.name }];
    });
  });
  if (matches.length !== 1) return;
  const candidate = matches[0];
  const otherRead = (api.tags[candidate.index].description ?? "").split("\n").some(line => {
    const [, name = "", description = ""] = line.split("|").map(s => s.trim().replaceAll("\x60", ""));
    return scopeToken.test(name) && name !== candidate.name && new RegExp("\\b" + resource + "\\b", "i").test(description) &&
      /\bread(?:s|ing|.only)?\b/i.test(description) && !/read and write|cannot read/i.test(description);
  });
  if (!otherRead) return candidate;
}

function resolveRead(page: Doc, pages: Doc[], read: Read): FirstRead | undefined {
  const api = page.api!;
  const tagIndex = api.tags.findIndex(t => read.tags.includes(t.name));
  const urls = sourceUrls(page, pages, read, tagIndex);
  const call = "GET " + read.path;
  const endpointPage = pages.find(p => p.blocks.some(b => b.text === call && b.heading === read.summary));
  const endpoint = { url: endpointPage?.url ?? urls.endpoint, section: read.summary,
    excerpt: call + " · " + read.summary + (read.description ? ". " + read.description.split("\n")[0].slice(0, 200) : "") };
  const requirements = read.security ?? api.security;
  const scopes = requiredScopes(api, requirements);
  if (scopes) return { path: read.path, scopes, endpoint,
    permission: { url: urls.endpoint, section: read.summary + " · OAuth security", excerpt: call + " requires " + scopes.join(" and ") + " for OAuth." } };
  // An empty OAuth array alone does not establish that user fields are readable.
  const resource = read.path.split("/").at(-1)!;
  const fieldRule = api.tags[tagIndex]?.description?.split(/(?<=[.!?])\s+/).find(s =>
    s.includes(resource) && /with any access token\s*\(no scopes are required\)/i.test(s));
  const field = fieldRule?.match(/access the (`?[a-z][a-z0-9_]*`?) on the /i)?.[1]?.replaceAll("`", "");
  if (field && fieldRule && !requirements?.some(r => Object.values(r).some(v => v.length))) {
    const defaults = pages.flatMap(p => p.blocks.map(b => ({ p, b }))).find(({ b }) =>
      /\bscopes?\b/i.test(b.text) && /if left blank,? the application will request all available scopes/i.test(b.text));
    return { path: read.path, scopes: [], field, endpoint,
      permission: { url: urls.tag, section: api.tags[tagIndex].name, excerpt: fieldRule },
      userAgent: /every request must include a .?User-Agent.? header/i.test(api.intro),
      consentDefault: defaults && { url: defaults.p.url + (defaults.b.anchor ? "#" + defaults.b.anchor : ""),
        section: defaults.b.heading, excerpt: defaults.b.text } };
  }
  if (requirements !== undefined) return;
  const row = readScopeRow(api, read);
  if (!row) return;
  const table = pages.find(p => !p.api && p.blocks.some(b => b.text === row.name + " · " + row.text));
  return { path: read.path, scopes: [row.name], endpoint,
    permission: { url: table?.url ?? page.url + "#/tags/" + row.index + "/description",
      section: row.tag + " · Permission scopes", excerpt: row.name + " · " + row.text } };
}

function inlinePermissions(page: Doc, operationTitle?: string, testExcerpt = ""): FirstRead[] {
  const reads: FirstRead[] = [];
  for (const block of page.blocks) {
    // Bind the scope to the method in the same statement. Nearby scopes may belong to a write or another feature.
    const match = /^GET (\/[\w./~-]+) requires (?:the )?([\w:.-]+) (?:OAuth )?scope[.!]?$/i.exec(block.text);
    if (!match || !scopeToken.test(match[2])) continue;
    const target = operationTitle ? operationName(block.heading) === operationName(operationTitle)
      : /first (?:call|request)|quick ?start/i.test(block.sectionPath ?? block.heading) || testExcerpt.includes("GET " + match[1] + " ");
    if (!target) continue;
    const citation = { url: page.url + (block.anchor ? "#" + block.anchor : ""), section: block.heading, excerpt: block.text };
    reads.push({ path: match[1], scopes: [match[2]], endpoint: citation, permission: citation });
  }
  return reads;
}

export function resolveFirstRead(pages: Doc[], operationTitle?: string, testExcerpt?: string) {
  const matches = pages.flatMap(page => {
    const read = page.api && selectRead(page.api, operationTitle, testExcerpt);
    const result = read && resolveRead(page, pages, read);
    return result ? [result] : page.api ? [] : inlinePermissions(page, operationTitle, testExcerpt);
  });
  if (matches.length && matches.every(r => r.path === matches[0].path && r.field === matches[0].field &&
      JSON.stringify(r.scopes) === JSON.stringify(matches[0].scopes))) return matches[0];
}

export function applyFirstRead(guide: Guide, read?: FirstRead): Guide {
  if (!read) return guide;
  const firstCall = guide.steps.find(s => s.id === "first-call" || s.id === "test");
  if (!firstCall) return guide;
  const sources = [...guide.sources];
  const ids: string[] = [];
  const cite = (id: string, finding: Citation) => {
    const previous = sources.find(s => s.url === finding.url && s.excerpt === finding.excerpt && s.checkedAt === guide.checkedAt);
    if (previous) {
      ids.push(previous.id);
      return;
    }
    sources.push({ id, title: guide.provider + " · " + finding.section, checkedAt: guide.checkedAt, ...finding });
    ids.push(id);
  };
  cite("first-read-endpoint", read.endpoint);
  cite("first-read-permission", read.permission);
  if (read.consentDefault) cite("first-read-consent", read.consentDefault);
  const call = "GET " + read.path;
  const minimum = read.scopes.length ? read.scopes.join(" + ") : "No named scope";
  const scopeAction = read.scopes.length
    ? "Request only " + read.scopes.join(" and ") + " for " + call + ". Compare the grant on the consent screen with that minimum."
    : "A valid user access token can read the " + read.field + " field without a named scope. " +
      (read.consentDefault ? "Leaving the scope parameter blank requests all available scopes. Inspect the grant and decline permissions outside your test." :
        "Check the provider’s consent defaults before authorizing.");
  const evidence = { kind: "documented" as const, text: read.permission.excerpt, sourceIds: [...new Set(ids)] };
  const permission: Step = { id: "permissions", title: "Minimum permission · " + minimum, phase: "First test",
    owner: "Developer", action: scopeAction, doneWhen: "You have reviewed the permissions on the test account’s grant for " + call + ".",
    blocker: "If the consent screen requests broader access, check the client’s scope configuration before continuing.", evidence };
  const steps = guide.steps.filter(s => s.id !== "permissions");
  const before = steps.findIndex(s => ["authorize", "consent", "exchange", firstCall.id].includes(s.id));
  steps.splice(before, 0, permission);
  const changed = steps.map(s => s.id !== firstCall.id ? s : { ...s,
    title: guide.toolkitSlug ? s.title : "Test " + call,
    action: "With the consenting test user’s access token, run " + call +
      (guide.toolkitSlug ? " using " + s.title.replace(/^Test /, "") : "") + ". " +
      (read.userAgent ? "Include a User-Agent header identifying your application. " : "") +
      (read.field ? "Read only the " + read.field + " field. This needs no named scope." : "The minimum OAuth permission is " + minimum + "."),
    doneWhen: read.field ? "A successful response contains the test user’s " + read.field + "." : s.doneWhen,
    evidence: { ...evidence, sourceIds: [...new Set([...ids, ...s.evidence.sourceIds])] } });
  return { ...guide, steps: changed, sources, nextAction: guide.nextAction === guide.steps[0]?.action ? changed[0].action : guide.nextAction };
}


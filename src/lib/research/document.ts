import { load } from "cheerio/slim";
import { publicUrl } from "./network";
import { indexApiSpec } from "./operation-permission";

export interface Doc {
  api?: ReturnType<typeof indexApiSpec>;
  specUrl?: string;
  url: string;
  title: string;
  links: { url: string; title: string; currentManual?: boolean }[];
  blocks: {
    heading: string;
    text: string;
    sectionPath?: string;
    anchor?: string;
  }[];
}

export function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function parseDoc(url: string, body: string, mime: string): Doc {
  const doc: Doc = { url, title: new URL(url).hostname, blocks: [], links: [] };
  const addLink = (href: string, title: string, context = "") => {
    try {
      const target = publicUrl(new URL(href, url).href);
      if (!target) return;
      const currentManual = /current|up.to.date|updated|latest/i.test(context) &&
        /authenticat|oauth|authoriz/i.test(title) && /help|guide|manual|document/i.test(title);
      const existing = doc.links.find((link) => link.url === target.href);
      if (existing) {
        if (currentManual) existing.currentManual = true;
      } else {
        doc.links.push({ url: target.href, title: clean(title).slice(0, 180), currentManual });
      }
    } catch {
      /* Ignore malformed links inside provider pages. */
    }
  };
  let heading = "Documentation";
  let anchor: string | undefined;
  let sectionPath = heading;
  const headings: string[] = [];
  const setHeading = (level: number, title: string, id?: string) => {
    heading = clean(title).slice(0, 100);
    headings.length = level - 1;
    headings.push(heading);
    sectionPath = headings.filter(Boolean).join(" / ");
    anchor = id;
  };
  const addText = (value: string) => {
    const text = clean(value);
    const previous = doc.blocks.at(-1);
    // An instruction and its endpoint are often in adjacent paragraphs.
    if (
      previous?.sectionPath === sectionPath &&
      /(?:address|endpoint|URL):$/i.test(previous.text) &&
      /^https:\/\/[^\s?#]+$/.test(text) &&
      publicUrl(text)
    ) {
      previous.text += " " + text;
      return;
    }
    if ((text.length < 24 && !/^GET \/\S+$/.test(text)) || text.length > 4000) return;
    if (!doc.blocks.some(block => block.text === text && block.sectionPath === sectionPath)) {
      doc.blocks.push({ heading, text, sectionPath, anchor });
    }
  };
  if (
    mime.includes("json") ||
    (/\.json$/.test(new URL(url).pathname) && !mime.includes("openapi"))
  ) {
    try {
      const spec = JSON.parse(body);
      if (!(spec.openapi || spec.swagger)) return doc;
      // OpenAPI documents often embed the provider's developer manual as Markdown.
      const chapters = [
        spec.info,
        ...(Array.isArray(spec.tags) ? spec.tags : []),
      ]
        .filter((chapter) => typeof chapter?.description === "string")
        .map(
          (chapter) =>
            "# " +
            (chapter.name || chapter.title || "Developer documentation") +
            "\n\n" +
            chapter.description,
        );
      const manual = parseDoc(url, chapters.join("\n\n"), "text/markdown; openapi");
      manual.api = indexApiSpec(spec);
      return manual;
    } catch {
      return doc;
    }
  }
  if (mime.includes("html")) {
    const $ = load(body);
    const embedded = $("redoc[spec-url]").first().attr("spec-url");
    if (embedded) {
      addLink(embedded, "OpenAPI specification");
      doc.specUrl = doc.links[0]?.url;
    }
    doc.title = clean(
      $("title").first().text() || $("h1").first().text() || doc.title,
    ).slice(0, 180);
    $("script,style,noscript,template,svg").remove();
    $("a[href]").each((_, e) => addLink($(e).attr("href") ?? "", $(e).text(), $(e).closest("p").text()));
    $(
      "nav, aside, footer, header, [role=navigation], pre, button, form",
    ).remove();
    const root = $("article").length
      ? $("article").first()
      : $("main").length
        ? $("main").first()
        : $("body");
    const selector = "h1,h2,h3,h4,h5,h6,p,li,tr,dd";
    const blocks = root.length ? root.find(selector) : $(selector);
    blocks.each((_, el) => {
      let node = $(el);
      if (el.tagName === "li") {
        node = node.clone();
        node.find("ul,ol,p").remove();
      }
      const value = clean(node.text());
      if (/^h[1-6]$/.test(el.tagName)) {
        setHeading(Number(el.tagName[1]), value, $(el).attr("id") ?? $(el).closest("[id]").attr("id"));
      } else {
        addText(value);
      }
    });
  } else {
    let paragraph: string[] = [];
    const flush = () => {
      if (paragraph.length)
        addText(
          paragraph
            .join(" ")
            .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
            .replace(
              /<\/?(?:Callout|CardGroup|Card|Tabs?|Badge|Steps?|Accordion|Note|Warning|Info|Tip|Image|div|p|br)\b[^>]*>/gi,
              "",
            )
            .replace(/[*`]/g, ""),
        );
      paragraph = [];
    };
    let code = false;
    for (const raw of body.split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith("```")) {
        flush();
        code = !code;
        continue;
      }
      if (code) continue;
      for (const m of line.matchAll(/\[([^\[\]]*)\]\(([^\s)]+)\)/g))
        addLink(m[2], m[1], line);
      if (/^#{1,6}\s/.test(line)) {
        flush();
        setHeading(line.indexOf(" "), line.replace(/^#+\s*/, ""));
        if (line.startsWith("# ") && doc.title === new URL(url).hostname)
          doc.title = heading;
      } else if (!line || line.startsWith("|")) {
        flush();
        const cells = line.split("|").map(cell => cell.trim().replace(/\x60/g, ""));
        if (/permission|scopes?/i.test(heading) && cells.length === 4 && /^[\w:.-]+$/.test(cells[1]) && /[a-z]/i.test(cells[2])) {
          addText(cells[1] + " · " + cells[2]);
        }
      } else if (/^[-*] |^\d+\. /.test(line)) {
        flush();
        paragraph = [line.replace(/^[-*] |^\d+\. /, "")];
      } else paragraph.push(line);
    }
    flush();
  }
  return doc;
}

// Prefer provider links describing how to register, authorize, test, and distribute a client.
export function rankLink(url: string, title: string, review = false): number {
  const target = new URL(url);
  const text = (target.pathname + " " + title).toLowerCase();
  if (/openapi(?:[-.\w]*)\.json$/i.test(target.pathname) || /^OpenAPI specification$/i.test(title)) return 23;
  if (
    /\.(jpg|png|svg|css|js|pdf|zip|mp4|xml)$/i.test(target.pathname) ||
    /\/api\/v\d\/|changelog|blog|community|forum|support\/tickets|\/login\b|\/signin\b/.test(
      text,
    )
  )
    return -20;
  if (
    /2-factor|two-factor|multi-factor|single.sign.on|\/(?:resources|customers|blog|integrations)\//.test(
      text,
    )
  )
    return -10;
  let score = 0;
  if (/de-authenticat|revo(?:ke|cation)|uninstall|logout/.test(text)) return -10;
  if (
    /^(?:developers?|documentation|api docs|api documentation|developer documentation|guides|authentication|oauth|api reference)$/i.test(
      title.trim(),
    )
  )
    score += 6;
  if (
    /^\/(?:developers?|docs)(?:\/|$)|^(?:developers?|docs)\./.test(
      target.pathname,
    ) ||
    /^(?:developers?|docs)\./.test(target.hostname)
  )
    score += 3;
  if (/oauth|o-auth/.test(text)) score += 10;
  if (/oauth(?:[ -]?2(?:\.0)?)?[ /_-]+provider|authorization[ /_-]+code[ /_-]+(?:flow|grant)|oauth[ /_-]+quickstart/.test(text)) score += 13;
  if (
    /register.{0,20}app|creat.{0,15}app|build.{0,15}app|app.{0,15}registr|app.manifest/.test(
      text,
    )
  )
    score += 8;
  if (/authorization|authentication|authorize|authenticat/.test(text))
    score += 5;
  if (
    /app.{0,20}(review|approv|distribut|publish)|(?:review|distribut|publish).{0,20}app|production.access|marketplace/.test(
      text,
    )
  )
    score += review ? 18 : 8;
  if (
    /developer|\/docs\b|documentation|\/api\b/.test(
      text + " " + target.hostname,
    )
  )
    score += 2;
  if (
    /single.sign.on|saml|social.login|authenticate.with|sign.in.with|\/operations\/|\/reference\//.test(
      text,
    )
  )
    score -= 6;
  if (
    /token|client.credentials|revoke/.test(text) &&
    !/register|create/.test(text)
  )
    score -= 3;
  return score;
}

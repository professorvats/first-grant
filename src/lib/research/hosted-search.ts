type SearchResponse = {
  output?: {
    action?: { sources?: { url?: string }[] };
    content?: {
      annotations?: { type?: string; url?: string; title?: string }[];
    }[];
  }[];
};

// A hosted search supplies candidate links. Only the provider page itself may supply evidence.
export async function openAiSearch(site: string, signal: AbortSignal) {
  const key = process.env.OPENAI_API_KEY;
  if (
    !key ||
    (process.env.OPENAI_BASE_URL &&
      !/^https:\/\/api\.openai\.com\/v1\/?$/.test(process.env.OPENAI_BASE_URL))
  )
    return [];
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.any([signal, AbortSignal.timeout(14000)]),
    body: JSON.stringify({
      model: process.env.OPENAI_SEARCH_MODEL || "gpt-4.1-mini",
      store: false,
      input:
        "Find official instructions on " + site + " for registering a third-party OAuth app, testing, and distributing it to customers. Include the applicable approval or review page. Cite primary documentation pages.",
      tools: [
        {
          type: "web_search",
          search_context_size: "low",
          filters: { allowed_domains: [site] },
        },
      ],
      tool_choice: "required",
      max_tool_calls: 1,
      max_output_tokens: 450,
      include: ["web_search_call.action.sources"],
    }),
  });
  if (!response.ok) return [];
  const data: SearchResponse = await response.json();
  const links: { url: string; title: string }[] = [];
  for (const item of data.output ?? []) {
    for (const content of item.content ?? []) {
      for (const annotation of content.annotations ?? []) {
        if (annotation.type === "url_citation" && annotation.url)
          links.push({ url: annotation.url, title: annotation.title ?? "" });
      }
    }
    for (const s of item.action?.sources ?? [])
      if (s.url && !links.some((l) => l.url === s.url))
        links.push({ url: s.url, title: "Official developer documentation" });
  }
  return links.slice(0, 8);
}

export async function extractOfficial(urls: string[], signal: AbortSignal) {
  const key = process.env.TAVILY_API_KEY;
  if (!key || !urls.length) return [];
  const response = await fetch("https://api.tavily.com/extract", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.any([signal, AbortSignal.timeout(6500)]),
    body: JSON.stringify({
      urls: urls.slice(0, 3),
      format: "markdown",
      extract_depth: "basic",
      timeout: 5,
    }),
  });
  if (!response.ok) return [];
  const data = (await response.json()) as {
    results?: { url: string; raw_content: string }[];
  };
  return (data.results ?? []).filter(
    (row) =>
      urls.includes(row.url) &&
      typeof row.raw_content === "string" &&
      row.raw_content.length <= 500000,
  );
}

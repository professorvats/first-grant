import { publicUrl } from "../src/lib/research/public-url";
export { publicUrl, siteOf, isPublicAddress } from "../src/lib/research/public-url";

// Sites' Worker has only public-internet egress. Give each redirect the same origin
// and URL checks as the initial request, and never forward cookies or credentials.
export async function download(value: string, signal: AbortSignal, allowed: (url: URL) => boolean, maxBytes = 2500000, accept = "text/html,text/markdown,text/plain,application/json;q=0.8") {
  const time = AbortSignal.any([signal, AbortSignal.timeout(6500)]);
  let url = publicUrl(value);
  for (let hop = 0; hop < 4; hop++) {
    if (!url || !allowed(url)) throw new Error("URL is outside the provider's public documentation.");
    const response = await fetch(url.href, { redirect: "manual", signal: time, headers: {
      "User-Agent": "FirstGrant/1.0 (public OAuth documentation research)",
      Accept: accept,
    } });
    if (response.status >= 300 && response.status < 400 && response.headers.has("location")) {
      url = publicUrl(new URL(response.headers.get("location")!, url).href);
      await response.body?.cancel();
      continue;
    }
    const mime = response.headers.get("content-type")?.toLowerCase() || "";
    if (response.status !== 200 || !/text\/|application\/(json|xml|xhtml)/.test(mime) || !response.body) {
      await response.body?.cancel();
      throw new Error("Public document unavailable.");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const pieces: string[] = [];
    let length = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > maxBytes) { await reader.cancel(); throw new Error("Document too large."); }
      pieces.push(decoder.decode(part.value, { stream: true }));
    }
    pieces.push(decoder.decode());
    return { url: url.href, mime, body: pieces.join("") };
  }
  throw new Error("Too many redirects.");
}

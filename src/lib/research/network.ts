import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { publicUrl, isPublicAddress } from "./public-url";
export { publicUrl, siteOf, isPublicAddress } from "./public-url";

export async function download(
  value: string,
  signal: AbortSignal,
  allowed: (url: URL) => boolean,
  maxBytes = 2_500_000,
) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(6500)]);
  let url = publicUrl(value);
  for (let i = 0; i < 4; i++) {
    if (!url || !allowed(url))
      throw new Error("URL is outside the provider's public documentation.");
    deadline.throwIfAborted();
    const addresses = await lookup(url.hostname, { all: true });
    if (
      !addresses.length ||
      addresses.some((item) => !isPublicAddress(item.address))
    )
      throw new Error("URL has no public address.");
    const current = url;
    // Connect to the exact address we examined. Keep TLS and HTTP bound to the original hostname.
    const addr = addresses.find((item) => item.family === 4) ?? addresses[0];
    const result = await new Promise<{
      redirect?: string;
      body: string;
      mime: string;
    }>((resolve, reject) => {
      const request = get(
        {
          hostname: addr.address,
          servername: current.hostname,
          agent: false,
          path: current.pathname + current.search,
          signal: deadline,
          headers: {
            host: current.host,
            "User-Agent":
              "FirstGrant/1.0 (public OAuth documentation research)",
            accept: "text/html,text/markdown,text/plain,application/json;q=0.8",
            "accept-encoding": "identity",
          },
        },
        (response) => {
          const status = response.statusCode ?? 0;
          if (status >= 300 && status < 400 && response.headers.location) {
            response.destroy();
            resolve({
              redirect: response.headers.location,
              body: "",
              mime: "",
            });
            return;
          }
          const mime = response.headers["content-type"]?.toLowerCase() ?? "";
          if (
            status !== 200 ||
            !/text\/|application\/(json|xml|xhtml)/.test(mime)
          ) {
            response.destroy();
            reject(new Error("Public document unavailable."));
            return;
          }
          let size = 0;
          const parts: Buffer[] = [];
          response.on("error", reject);
          response.on("data", (part: Buffer) => {
            size += part.length;
            if (size > maxBytes) {
              response.destroy(new Error("Document too large."));
              return;
            }
            parts.push(part);
          });
          response.on("end", () =>
            resolve({ body: Buffer.concat(parts).toString("utf8"), mime }),
          );
        },
      );
      request.on("error", reject);
    });
    if (!result.redirect)
      return { url: current.href, body: result.body, mime: result.mime };
    url = publicUrl(new URL(result.redirect, current).href);
  }
  throw new Error("Too many redirects.");
}

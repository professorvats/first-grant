import { lookup } from "node:dns/promises";
import { get } from "node:https";
import ipaddr from "ipaddr.js";
import { publicUrl, isPublicAddress } from "./public-url";
export { publicUrl, siteOf, isPublicAddress } from "./public-url";

type Address = { address: string; family: number };

export function selectPublicAddress(records: Address[]): Address | undefined {
  const ipv4 = new Set(
    records
      .filter((r) => r.family === 4 && isPublicAddress(r.address))
      .map((r) => r.address),
  );
  // Some DNS resolvers synthesize a NAT64 answer alongside each ordinary A record.
  // Only ignore that exact duplicate. The socket still connects to a checked public IP.
  const addresses = records.filter((record) => {
    if (record.family !== 6) return true;
    const v6 = ipaddr.parse(record.address);
    if (v6.kind() !== "ipv6" || !v6.match(ipaddr.parseCIDR("64:ff9b::/96")))
      return true;
    return !ipv4.has(v6.toByteArray().slice(12).join("."));
  });
  if (
    !addresses.length ||
    addresses.some((record) => !isPublicAddress(record.address))
  )
    return;
  return addresses.find((record) => record.family === 4) ?? addresses[0];
}

export async function download(
  value: string,
  signal: AbortSignal,
  allowed: (url: URL) => boolean,
  maxBytes = 2_500_000,
  accept = "text/html,text/markdown,text/plain,application/json;q=0.8",
) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(6500)]);
  let url = publicUrl(value);
  for (let i = 0; i < 4; i++) {
    if (!url || !allowed(url))
      throw new Error("URL is outside the provider's public documentation.");
    deadline.throwIfAborted();
    const addresses = await lookup(url.hostname, { all: true });
    const addr = selectPublicAddress(addresses);
    if (!addr) throw new Error("URL has no public address.");
    const current = url;
    // Preserve the resolver's NAT64 route on IPv6 networks after validating its public A record.
    const first = addresses[0];
    const viaNat64 = first?.family === 6 && addr.family === 4 &&
      ipaddr.parse(first.address).match(ipaddr.parseCIDR("64:ff9b::/96")) &&
      ipaddr.parse(first.address).toByteArray().slice(12).join(".") === addr.address;
    const result = await new Promise<{
      redirect?: string;
      body: string;
      mime: string;
    }>((resolve, reject) => {
      const request = get(
        {
          hostname: viaNat64 ? first.address : addr.address,
          servername: current.hostname,
          agent: false,
          path: current.pathname + current.search,
          signal: deadline,
          headers: {
            host: current.host,
            "User-Agent":
              "FirstGrant/1.0 (public OAuth documentation research)",
            accept,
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

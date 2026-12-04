import ipaddr from "ipaddr.js";
import { getDomain } from "tldts";

export function publicUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !getDomain(url.hostname, { allowPrivateDomains: true }) ||
      ipaddr.isValid(url.hostname.replace(/^\[|\]$/g, ""))
    )
      return;
    if (
      url.hostname.length > 253 ||
      /(?:^|\.)(localhost|internal|local|test|invalid|example|onion)$/.test(
        url.hostname,
      )
    )
      return;
    url.hash = "";
    return url;
  } catch {
    return;
  }
}

export function siteOf(url: URL): string {
  return getDomain(url.hostname, { allowPrivateDomains: true }) ?? "";
}

export function isPublicAddress(address: string): boolean {
  try {
    return ipaddr.process(address).range() === "unicast";
  } catch {
    return false;
  }
}

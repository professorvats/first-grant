import ipaddr from "ipaddr.js";

export function isIP(host: string) {
  if (!ipaddr.isValid(host)) return 0;
  return ipaddr.parse(host).kind() === "ipv4" ? 4 : 6;
}
export const randomUUID = () => crypto.randomUUID();

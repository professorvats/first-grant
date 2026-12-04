import { env } from "cloudflare:workers";

// esbuild maps the standard server's process.env reads to runtime bindings.
export const runtimeProcess = { env };

import * as esbuild from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { basename, dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { rm, mkdir, cp, readFile } from "node:fs/promises";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = resolve(root, "dist");
const hosting = (name) => resolve(root, "hosting", name);
const shared = {
  absWorkingDir: root, bundle: true, format: "esm", platform: "browser", target: "es2022", jsx: "automatic",
  minifyWhitespace: true, minifySyntax: true, legalComments: "none",
  define: { "process.env.NODE_ENV": '"production"' }, loader: { ".woff2": "file" },
  // Stable CSS-module names must match in both the independent SSR and browser builds.
  minifyIdentifiers: false, logLevel: "warning",
};
const utilityStyles = {
  name: "workspace-tailwind",
  setup(build) {
    build.onLoad({ filter: /[\/]app[\/]globals\.css$/ }, async ({ path }) => {
      const source = await readFile(path, "utf8");
      const result = await postcss([tailwind({ base: root, optimize: true })]).process(source, { from: path });
      return { contents: result.css, loader: "css", resolveDir: dirname(path) };
    });
  },
};
const client = await esbuild.build({
  ...shared, entryPoints: ["hosting/client.tsx"], entryNames: "app-[hash]", outdir: ".site-build",
  assetNames: "[name]-[hash]", publicPath: "/assets", plugins: [utilityStyles], write: false,
});
const types = { ".js": "text/javascript;charset=utf-8", ".css": "text/css;charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const assets = {};
let jsPath, cssPath;
for (const file of client.outputFiles) {
  const extension = extname(file.path);
  const key = "/assets/" + basename(file.path);
  const binary = extension === ".woff2";
  if (extension === ".js") jsPath = key;
  if (extension === ".css") cssPath = key;
  assets[key] = { type: types[extension], binary, data: binary ? Buffer.from(file.contents).toString("base64") : file.text };
}
if (!jsPath || !cssPath) throw new Error("Client JS or CSS bundle missing");
assets["/icon.svg"] = { type: types[".svg"], binary: false, data: await readFile(resolve(root, "src/app/icon.svg"), "utf8") };

assets["/first-grant-agent.tar.gz"] = { type: "application/gzip", binary: true, data: (await readFile(resolve(root, "public/first-grant-agent.tar.gz"))).toString("base64") };

await rm(dist, { recursive: true, force: true });
await mkdir(resolve(dist, "server"), { recursive: true });
await mkdir(resolve(dist, ".openai"), { recursive: true });
await esbuild.build({
  ...shared, entryPoints: ["hosting/worker.tsx"], outfile: resolve(dist, "server/index.js"),
  alias: {
    "@/lib/store": hosting("store.ts"),
    "node:net": hosting("network-primitives.ts"), "node:crypto": hosting("network-primitives.ts"),
  },
  external: ["cloudflare:workers"], inject: [hosting("runtime-env.ts")],
  define: { ...shared.define, "process.env": "runtimeProcess.env" },
  plugins: [{
    name: "sites-asset-bindings",
    setup(build) {
      build.onResolve({ filter: /^site:assets$/ }, () => ({ path: "bundle", namespace: "site" }));
      build.onLoad({ filter: /.*/, namespace: "site" }, () => ({
        contents: `export const assets=${JSON.stringify(assets)};export const jsPath=${JSON.stringify(jsPath)},cssPath=${JSON.stringify(cssPath)};`,
      }));
      build.onResolve({ filter: /^(?:\.\/network|@\/lib\/research\/network)$/ }, args => {
        if (args.path.startsWith("@/") || dirname(args.importer).endsWith("/lib/research")) return { path: hosting("network.ts") };
      });
    },
  }],
});
await rm(resolve(dist, "server/index.css"), { force: true });
await cp(resolve(root, ".openai/hosting.json"), resolve(dist, ".openai/hosting.json"));
const bundle = await readFile(resolve(dist, "server/index.js"));
console.log(`Built Sites Worker (${(bundle.length / 1048576).toFixed(2)} MiB). ${Object.keys(assets).length} browser assets embedded.`);

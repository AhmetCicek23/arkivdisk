/**
 * Packaged resources/core-dist için ESM bundle.
 * jpeg-js/pngjs/exifr gömülür; node:* external.
 */
import * as esbuild from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.join(root, "packages", "core", "dist", "index.js");
const outDir = path.join(root, "packages", "core", "bundle");
const outfile = path.join(outDir, "index.js");

await mkdir(outDir, { recursive: true });

await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile,
  target: ["node20"],
  sourcemap: false,
  logLevel: "info",
  packages: "bundle",
  banner: {
    js: `import { createRequire as __arkivCreateRequire } from 'node:module';
const require = __arkivCreateRequire(import.meta.url);`,
  },
});

await writeFile(
  path.join(outDir, "package.json"),
  JSON.stringify(
    { name: "@arkivdisk/core-bundle", type: "module", private: true },
    null,
    2,
  ) + "\n",
);

console.log("bundled", outfile);

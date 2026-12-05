/**
 * Alternatif/yedek: dist + runtime npm deps → packages/core/pack
 * (bundle başarısız olursa electron-builder buradan kopyalanabilir)
 */
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "packages", "core", "dist");
const pack = path.join(root, "packages", "core", "pack");
const deps = ["jpeg-js", "pngjs", "exifr", "piexifjs"];

await rm(pack, { recursive: true, force: true });
await mkdir(path.join(pack, "node_modules"), { recursive: true });
await cp(dist, pack, { recursive: true });

for (const name of deps) {
  const src = path.join(root, "node_modules", name);
  const dest = path.join(pack, "node_modules", name);
  await cp(src, dest, { recursive: true });
}

await writeFile(
  path.join(pack, "package.json"),
  JSON.stringify(
    {
      name: "@arkivdisk/core-pack",
      type: "module",
      private: true,
      dependencies: Object.fromEntries(deps.map((d) => [d, "*"])),
    },
    null,
    2,
  ) + "\n",
);

console.log("packed", pack, "deps", deps.join(","));

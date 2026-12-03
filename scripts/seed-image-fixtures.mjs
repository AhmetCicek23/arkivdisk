import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const core = await import(
  pathToFileURL(path.join(root, "packages", "core", "dist", "index.js")).href
);

const dir = path.join(root, "testdata", "images");
await mkdir(dir, { recursive: true });

const a = core.gradientGray(48, 48);
const b = core.gradientGray(48, 48);
b.pixels[200] = Math.max(0, (b.pixels[200] - 4) & 255);
const c = core.stripesGray(48, 48);

await writeFile(path.join(dir, "grad-a.bmp"), core.encodeBmp24(a));
await writeFile(path.join(dir, "grad-b-benzer.bmp"), core.encodeBmp24(b));
await writeFile(path.join(dir, "serit-farkli.bmp"), core.encodeBmp24(c));
await writeFile(path.join(dir, "grad-a.jpg"), core.encodeJpegGray(a));
await writeFile(path.join(dir, "grad-b-benzer.png"), core.encodePngGray(b));
await writeFile(path.join(dir, "serit-farkli.jpg"), core.encodeJpegGray(c));
console.log("seeded bmp/jpeg/png", dir);

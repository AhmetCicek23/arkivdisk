import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const corePath = path.join(root, "packages", "core", "dist", "index.js");
const core = await import(pathToFileURL(corePath).href);

const drives = await core.listDrives();
for (const d of drives) {
  console.log(
    `${d.letter}: | ${d.label || "-"} | ${d.fileSystem || "?"} | ${core.formatBytes(d.usedBytes)}/${core.formatBytes(d.totalBytes)} | ${d.isRemovable ? "removable" : "local"} | id=${d.id}`,
  );
}
console.log(`Toplam: ${drives.length} birim (salt okunur listeleme)`);

/**
 * Basit uygulama ikonu: PNG (256) + ICO (çok boyutlu).
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import pngToIco from "png-to-ico";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const buildDir = path.join(root, "apps", "desktop", "build");
await mkdir(buildDir, { recursive: true });

function diskIcon(size) {
  const png = new PNG({ width: size, height: size });
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const rOuter = size * 0.42;
  const rHole = size * 0.12;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      const i = (size * y + x) << 2;
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      if (d <= rOuter && d >= rHole) {
        // teal halka (arkiv / disk)
        const t = (d - rHole) / (rOuter - rHole);
        r = Math.round(15 + 20 * t);
        g = Math.round(110 - 20 * t);
        b = Math.round(106 + 10 * (1 - t));
        a = 255;
        // highlight
        if (dy < -rOuter * 0.2 && d < rOuter * 0.85) {
          r = Math.min(255, r + 35);
          g = Math.min(255, g + 45);
          b = Math.min(255, b + 30);
        }
      } else if (d < rHole) {
        r = 247;
        g = 249;
        b = 251;
        a = 255;
      }
      png.data[i] = r;
      png.data[i + 1] = g;
      png.data[i + 2] = b;
      png.data[i + 3] = a;
    }
  }
  return PNG.sync.write(png);
}

const png256 = diskIcon(256);
const png128 = diskIcon(128);
const png64 = diskIcon(64);
const png48 = diskIcon(48);
const png32 = diskIcon(32);
const png16 = diskIcon(16);

await writeFile(path.join(buildDir, "icon.png"), png256);
await writeFile(path.join(buildDir, "icon-256.png"), png256);
const ico = await pngToIco([png256, png128, png64, png48, png32, png16]);
await writeFile(path.join(buildDir, "icon.ico"), ico);

// SVG kaynak
const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" role="img" aria-label="ArkivDisk">
  <rect width="256" height="256" rx="48" fill="#e8edf2"/>
  <circle cx="128" cy="128" r="88" fill="#0f6e6a"/>
  <circle cx="128" cy="128" r="28" fill="#f7f9fb"/>
  <ellipse cx="100" cy="96" rx="36" ry="18" fill="#5aa8a4" opacity="0.55"/>
</svg>`;
await writeFile(path.join(buildDir, "icon.svg"), svg);
console.log("icon written", buildDir);

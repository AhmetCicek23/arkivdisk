/**
 * release artefaktlarını masaüstü ArkivDisk klasörüne kopyalar.
 */
import { mkdir, copyFile, writeFile, access, readdir } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const releaseDir = path.join(root, "apps", "desktop", "release");
const desktop =
  process.env.USERPROFILE
    ? path.join(process.env.USERPROFILE, "Desktop", "ArkivDisk")
    : path.join(os.homedir(), "Desktop", "ArkivDisk");

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

await mkdir(desktop, { recursive: true });

const pkg = JSON.parse(
  await (await import("node:fs/promises")).readFile(
    path.join(root, "apps", "desktop", "package.json"),
    "utf8",
  ),
);
const ver = pkg.version || "0.0.0";
const entries = (await exists(releaseDir)) ? await readdir(releaseDir) : [];
const wanted = entries.filter(
  (name) =>
    /^ArkivDisk/i.test(name) &&
    name.includes(ver) &&
    (name.endsWith(".exe") || name.endsWith(".zip")),
);

if (wanted.length === 0) {
  console.warn("Uyarı: release içinde ArkivDisk*.exe/.zip bulunamadı:", releaseDir);
}

for (const name of wanted) {
  const src = path.join(releaseDir, name);
  const dest = path.join(desktop, name);
  await copyFile(src, dest);
  console.log("kopyalandı", dest);
}

const unpackedExe = path.join(releaseDir, "win-unpacked", "ArkivDisk.exe");
let unpackedNote = "";
if (await exists(unpackedExe)) {
  unpackedNote = `\nUnpacked (geliştirme/hızlı deneme):\n${unpackedExe}\n`;
}

const readme = `# ArkivDisk — kurulum

Bu klasör: ${desktop}

## Nasıl kurulur

1. **Kurulum (önerilen):** \`ArkivDisk-*-x64.exe\` dosyasını çalıştırın (NSIS).
   - Kurulum dizinini seçebilirsiniz.
   - Masaüstü kısayolu oluşturulur.
2. **Portable:** \`ArkivDisk-Portable-*.exe\` — kurulum olmadan çalışır.
3. **ZIP:** arşivi açıp içindeki uygulamayı çalıştırın.
${unpackedNote}
## Güvenlik

- İlk açılışta yardım sihirbazı görünür (Bir daha gösterme / Yardım menüsü).
- Dry-run varsayılan; kullanıcı diskine izinsiz yazma yok; kalıcı silme yok.
- Kod imzası yok — Windows SmartScreen uyarısı normal olabilir.

## Sürüm

v0.2.1 · https://github.com/AhmetCicek23/arkivdisk
`;

await writeFile(path.join(desktop, "KURULUM.txt"), readme, "utf8");
console.log("masaüstü klasör:", desktop);

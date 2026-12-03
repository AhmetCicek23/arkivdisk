import { readFile, stat } from "node:fs/promises";
import path from "node:path";

export type MediaKind =
  | "photo"
  | "video"
  | "audio"
  | "document"
  | "spreadsheet"
  | "presentation"
  | "archive"
  | "code"
  | "other"
  | "unreadable";

export interface ClassificationResult {
  path: string;
  extension: string;
  kind: MediaKind;
  categoryFolder: string;
  detectedMime: string | null;
  realFormat: string | null;
  metadata: Record<string, string | number | boolean | null>;
  confidence: "low" | "medium" | "high";
  notes: string[];
}

const EXT_MAP: Record<string, { kind: MediaKind; folder: string; mime: string }> = {
  ".jpg": { kind: "photo", folder: "Fotograflar", mime: "image/jpeg" },
  ".jpeg": { kind: "photo", folder: "Fotograflar", mime: "image/jpeg" },
  ".png": { kind: "photo", folder: "Fotograflar", mime: "image/png" },
  ".bmp": { kind: "photo", folder: "Fotograflar", mime: "image/bmp" },
  ".gif": { kind: "photo", folder: "Fotograflar", mime: "image/gif" },
  ".webp": { kind: "photo", folder: "Fotograflar", mime: "image/webp" },
  ".heic": { kind: "photo", folder: "Fotograflar", mime: "image/heic" },
  ".mp4": { kind: "video", folder: "Videolar", mime: "video/mp4" },
  ".mkv": { kind: "video", folder: "Videolar", mime: "video/x-matroska" },
  ".mov": { kind: "video", folder: "Videolar", mime: "video/quicktime" },
  ".avi": { kind: "video", folder: "Videolar", mime: "video/x-msvideo" },
  ".mp3": { kind: "audio", folder: "Ses", mime: "audio/mpeg" },
  ".wav": { kind: "audio", folder: "Ses", mime: "audio/wav" },
  ".flac": { kind: "audio", folder: "Ses", mime: "audio/flac" },
  ".pdf": { kind: "document", folder: "Belgeler", mime: "application/pdf" },
  ".doc": { kind: "document", folder: "Belgeler", mime: "application/msword" },
  ".docx": {
    kind: "document",
    folder: "Belgeler",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
  ".txt": { kind: "document", folder: "Belgeler", mime: "text/plain" },
  ".md": { kind: "document", folder: "Belgeler", mime: "text/markdown" },
  ".xlsx": {
    kind: "spreadsheet",
    folder: "E-Tablolar",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
  ".xls": { kind: "spreadsheet", folder: "E-Tablolar", mime: "application/vnd.ms-excel" },
  ".pptx": {
    kind: "presentation",
    folder: "Sunumlar",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  },
  ".zip": { kind: "archive", folder: "Arsivler", mime: "application/zip" },
  ".rar": { kind: "archive", folder: "Arsivler", mime: "application/vnd.rar" },
  ".7z": { kind: "archive", folder: "Arsivler", mime: "application/x-7z-compressed" },
  ".ts": { kind: "code", folder: "Kod", mime: "text/typescript" },
  ".js": { kind: "code", folder: "Kod", mime: "text/javascript" },
  ".py": { kind: "code", folder: "Kod", mime: "text/x-python" },
};

function sniffFormat(buf: Buffer): { format: string; mime: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { format: "jpeg", mime: "image/jpeg" };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return { format: "png", mime: "image/png" };
  }
  if (buf.length >= 2 && buf.toString("ascii", 0, 2) === "BM") {
    return { format: "bmp", mime: "image/bmp" };
  }
  if (buf.length >= 4 && buf.toString("ascii", 0, 4) === "%PDF") {
    return { format: "pdf", mime: "application/pdf" };
  }
  if (buf.length >= 4 && buf.toString("ascii", 0, 4) === "PK\u0003\u0004") {
    return { format: "zip-container", mime: "application/zip" };
  }
  if (buf.length >= 8 && buf.toString("ascii", 4, 8) === "ftyp") {
    return { format: "mp4-family", mime: "video/mp4" };
  }
  if (buf.length >= 3 && buf.toString("ascii", 0, 3) === "ID3") {
    return { format: "mp3", mime: "audio/mpeg" };
  }
  return null;
}

/** Minimal JPEG EXIF/APP1 tarama — tam parser değil; iskelet. */
function peekJpegMetadata(
  buf: Buffer,
): Record<string, string | number | boolean | null> {
  const meta: Record<string, string | number | boolean | null> = {
    hasExifApp1: false,
    softOrientation: null,
  };
  if (!(buf[0] === 0xff && buf[1] === 0xd8)) return meta;
  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) break;
    const marker = buf[offset + 1]!;
    const size = buf.readUInt16BE(offset + 2);
    if (marker === 0xe1) {
      const start = offset + 4;
      const head = buf.toString("ascii", start, start + 4);
      meta.hasExifApp1 = head === "Exif";
      // Orientation tag 0x0112 araması (kaba)
      const slice = buf.subarray(start, Math.min(buf.length, start + size));
      const idx = slice.indexOf(Buffer.from([0x01, 0x12]));
      if (idx >= 0 && idx + 8 < slice.length) {
        meta.softOrientation = slice.readUInt16BE(idx + 8);
      }
      break;
    }
    if (marker === 0xda) break; // SOS
    offset += 2 + size;
  }
  return meta;
}

export async function classifyFile(filePath: string): Promise<ClassificationResult> {
  const extension = path.extname(filePath).toLowerCase();
  const notes: string[] = [];
  const byExt = EXT_MAP[extension];
  let kind: MediaKind = byExt?.kind ?? "other";
  let categoryFolder = byExt?.folder ?? "Diger";
  let detectedMime: string | null = byExt?.mime ?? null;
  let realFormat: string | null = null;
  let confidence: ClassificationResult["confidence"] = byExt ? "medium" : "low";
  const metadata: Record<string, string | number | boolean | null> = {};

  try {
    const st = await stat(filePath);
    metadata.sizeBytes = st.size;
    metadata.modifiedAt = st.mtime.toISOString();
    const buf = await readFile(filePath);
    const head = buf.subarray(0, Math.min(buf.length, 64 * 1024));
    const sniff = sniffFormat(head);
    if (sniff) {
      realFormat = sniff.format;
      detectedMime = sniff.mime;
      if (byExt && byExt.mime !== sniff.mime && sniff.format !== "zip-container") {
        notes.push(
          `Uzantı (${extension}) ile içerik (${sniff.format}) uyuşmayabilir.`,
        );
        confidence = "medium";
      } else if (!byExt) {
        confidence = "medium";
      } else {
        confidence = "high";
      }
      if (sniff.format === "jpeg") {
        Object.assign(metadata, peekJpegMetadata(head));
        kind = "photo";
        categoryFolder = "Fotograflar";
      }
      if (sniff.format === "png" || sniff.format === "bmp") {
        kind = "photo";
        categoryFolder = "Fotograflar";
      }
      if (sniff.format === "pdf") {
        kind = "document";
        categoryFolder = "Belgeler";
      }
      if (sniff.format === "mp4-family") {
        kind = "video";
        categoryFolder = "Videolar";
        notes.push("Kapsayıcı ftyp görüldü; ayrıntılı video metadata sonraki katman.");
      }
    } else {
      notes.push("İçerik imzası tanınmadı; uzantıya güveniliyor.");
    }
  } catch (err) {
    return {
      path: filePath,
      extension,
      kind: "unreadable",
      categoryFolder: "Sorunlu_Dosyalar",
      detectedMime: null,
      realFormat: null,
      metadata,
      confidence: "low",
      notes: [err instanceof Error ? err.message : String(err)],
    };
  }

  return {
    path: filePath,
    extension,
    kind,
    categoryFolder,
    detectedMime,
    realFormat,
    metadata,
    confidence,
    notes,
  };
}

export async function classifyMany(
  paths: string[],
): Promise<ClassificationResult[]> {
  const out: ClassificationResult[] = [];
  for (const p of paths) out.push(await classifyFile(p));
  return out;
}

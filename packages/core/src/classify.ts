import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { photoCategoryFolder, readPhotoExif } from "./exif.js";
import { isVideoPath, readVideoMeta } from "./video-meta.js";
import {
  isDocumentPath,
  readDocumentMeta,
} from "./document-meta.js";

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
      if (sniff.format === "jpeg" || sniff.format === "png") {
        kind = "photo";
        const exif = await readPhotoExif(filePath);
        metadata.dateTaken = exif.dateTaken;
        metadata.dateTakenYear = exif.dateTakenYear;
        metadata.dateTakenMonth = exif.dateTakenMonth;
        metadata.cameraMake = exif.cameraMake;
        metadata.cameraModel = exif.cameraModel;
        metadata.lensModel = exif.lensModel;
        metadata.orientation = exif.orientation;
        metadata.gpsLatitude = exif.gpsLatitude;
        metadata.gpsLongitude = exif.gpsLongitude;
        metadata.software = exif.software;
        categoryFolder = photoCategoryFolder(exif);
        if (exif.dateTaken) {
          notes.push(`Çekim tarihi: ${exif.dateTaken}`);
          confidence = "high";
        } else {
          notes.push("EXIF tarih yok; genel Fotograflar klasörü.");
        }
        if (exif.cameraMake || exif.cameraModel) {
          notes.push(
            `Kamera: ${[exif.cameraMake, exif.cameraModel].filter(Boolean).join(" ")}`,
          );
        }
      }
      if (sniff.format === "bmp") {
        kind = "photo";
        categoryFolder = "Fotograflar";
      }
      if (sniff.format === "pdf" || sniff.format === "zip-container") {
        const dmeta = await readDocumentMeta(filePath);
        if (dmeta.format === "pdf" || sniff.format === "pdf") {
          kind = "document";
          categoryFolder = "Belgeler";
          realFormat = dmeta.format || "pdf";
          metadata.docTitle = dmeta.titleHint;
          metadata.docPages = dmeta.pageOrPartHint;
          metadata.docHints = dmeta.contentHints.join("|") || null;
          notes.push(...dmeta.notes);
          for (const h of dmeta.contentHints) notes.push(h);
          if (dmeta.titleHint || dmeta.pageOrPartHint != null) confidence = "high";
        } else if (dmeta.format === "docx" || dmeta.format === "odt") {
          kind = "document";
          categoryFolder = "Belgeler";
          realFormat = dmeta.format;
          metadata.docHints = dmeta.contentHints.join("|") || null;
          notes.push(...dmeta.notes);
          confidence = "high";
        } else if (byExt?.kind === "document") {
          kind = "document";
          categoryFolder = "Belgeler";
          notes.push(...dmeta.notes);
        } else if (byExt?.kind === "archive" || sniff.format === "zip-container") {
          kind = byExt?.kind ?? "archive";
          categoryFolder = byExt?.folder ?? "Arsivler";
        }
      }
      if (sniff.format === "mp4-family" || sniff.format === "avi") {
        kind = "video";
        categoryFolder = "Videolar";
        const vmeta = await readVideoMeta(filePath);
        metadata.videoFormat = vmeta.format;
        metadata.videoBrand = vmeta.brand;
        metadata.durationSeconds = vmeta.durationSeconds;
        metadata.videoWidth = vmeta.width;
        metadata.videoHeight = vmeta.height;
        notes.push(...vmeta.notes);
        if (vmeta.durationSeconds != null) confidence = "high";
      }
    } else if (isVideoPath(filePath)) {
      kind = "video";
      categoryFolder = "Videolar";
      const vmeta = await readVideoMeta(filePath);
      metadata.videoFormat = vmeta.format;
      metadata.videoBrand = vmeta.brand;
      metadata.durationSeconds = vmeta.durationSeconds;
      notes.push(...vmeta.notes);
    } else if (isDocumentPath(filePath) || byExt?.kind === "document") {
      kind = "document";
      categoryFolder = "Belgeler";
      const dmeta = await readDocumentMeta(filePath);
      realFormat = dmeta.format || realFormat;
      metadata.docTitle = dmeta.titleHint;
      metadata.docPages = dmeta.pageOrPartHint;
      metadata.docHints = dmeta.contentHints.join("|") || null;
      notes.push(...dmeta.notes);
      for (const h of dmeta.contentHints) notes.push(h);
      if (dmeta.format === "doc" || dmeta.format === "docx" || dmeta.format === "pdf") {
        confidence = "high";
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

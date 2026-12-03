import { open } from "node:fs/promises";
import path from "node:path";

export interface VideoMeta {
  format: string | null;
  brand: string | null;
  durationSeconds: number | null;
  timescale: number | null;
  width: number | null;
  height: number | null;
  notes: string[];
}

const VIDEO_EXT = new Set([
  ".mp4",
  ".m4v",
  ".mov",
  ".m4a",
  ".3gp",
  ".3g2",
]);

function readU32(buf: Buffer, offset: number): number {
  return buf.readUInt32BE(offset);
}

function readU64(buf: Buffer, offset: number): bigint {
  return buf.readBigUInt64BE(offset);
}

/**
 * Hafif MP4/MOV metadata — ffmpeg yok.
 * ftyp markası + moov/mvhd süresi (varsa); aksi halde null süre.
 */
export async function readVideoMeta(filePath: string): Promise<VideoMeta> {
  const notes: string[] = [];
  const ext = path.extname(filePath).toLowerCase();
  const result: VideoMeta = {
    format: VIDEO_EXT.has(ext) ? ext.slice(1) : null,
    brand: null,
    durationSeconds: null,
    timescale: null,
    width: null,
    height: null,
    notes,
  };

  let handle;
  try {
    handle = await open(filePath, "r");
    const head = Buffer.alloc(32);
    const { bytesRead } = await handle.read(head, 0, 32, 0);
    if (bytesRead < 12) {
      notes.push("Dosya çok kısa.");
      return result;
    }

    const boxType = head.toString("ascii", 4, 8);
    if (boxType === "ftyp") {
      result.brand = head.toString("ascii", 8, 12).replace(/\0/g, "").trim() || null;
      result.format = result.format || "mp4-family";
      notes.push(`ftyp brand: ${result.brand ?? "?"}`);
    } else if (head.toString("ascii", 0, 4) === "RIFF") {
      result.format = "avi";
      notes.push("RIFF/AVI — süre için ayrı ayrıştırıcı yok (iskelet).");
      return result;
    } else {
      notes.push("Tanıdık video imzası yok; uzantıya güveniliyor.");
      return result;
    }

    // moov/mvhd için ilk ~8 MiB tara (büyük dosyalarda yeterli genelde)
    const maxScan = 8 * 1024 * 1024;
    const stat = await handle.stat();
    const scanSize = Math.min(stat.size, maxScan);
    const chunk = Buffer.alloc(scanSize);
    await handle.read(chunk, 0, scanSize, 0);

    const mvhd = findBox(chunk, "mvhd");
    if (mvhd) {
      const ver = chunk[mvhd.offset]!;
      let timescale: number;
      let duration: number | bigint;
      if (ver === 1) {
        timescale = readU32(chunk, mvhd.offset + 20);
        duration = readU64(chunk, mvhd.offset + 24);
      } else {
        timescale = readU32(chunk, mvhd.offset + 12);
        duration = readU32(chunk, mvhd.offset + 16);
      }
      result.timescale = timescale;
      if (timescale > 0) {
        const durNum = typeof duration === "bigint" ? Number(duration) : duration;
        result.durationSeconds = Math.round((durNum / timescale) * 1000) / 1000;
        notes.push(`Süre ~${result.durationSeconds}s (mvhd)`);
      }
    } else {
      notes.push("mvhd bulunamadı (moov sonda olabilir); süre bilinmiyor.");
    }

    const tkhd = findBox(chunk, "tkhd");
    if (tkhd) {
      const ver = chunk[tkhd.offset]!;
      // width/height fixed-point 16.16 at end of tkhd
      const base = ver === 1 ? tkhd.offset + 84 : tkhd.offset + 72;
      if (base + 8 <= chunk.length) {
        result.width = Math.round(readU32(chunk, base) / 65536);
        result.height = Math.round(readU32(chunk, base + 4) / 65536);
        if (result.width === 0) result.width = null;
        if (result.height === 0) result.height = null;
      }
    }
  } catch (err) {
    notes.push(err instanceof Error ? err.message : String(err));
  } finally {
    await handle?.close().catch(() => undefined);
  }

  return result;
}

function findBox(
  buf: Buffer,
  type: string,
): { offset: number; size: number } | null {
  let i = 0;
  while (i + 8 <= buf.length) {
    let size = readU32(buf, i);
    const boxType = buf.toString("ascii", i + 4, i + 8);
    let header = 8;
    if (size === 1 && i + 16 <= buf.length) {
      size = Number(readU64(buf, i + 8));
      header = 16;
    }
    if (size < header) break;
    if (boxType === type) {
      return { offset: i + header, size: size - header };
    }
    // recurse into containers
    if (["moov", "trak", "mdia", "minf", "stbl"].includes(boxType)) {
      const inner = findBox(buf.subarray(i + header, i + size), type);
      if (inner) {
        return {
          offset: i + header + inner.offset,
          size: inner.size,
        };
      }
    }
    if (size === 0) break;
    i += size;
  }
  return null;
}

export function isVideoPath(filePath: string): boolean {
  return VIDEO_EXT.has(path.extname(filePath).toLowerCase());
}

/** Minimal ftyp-only “video” fixture (süre yok) — test için. */
export function encodeMinimalFtypMp4(brand = "isom"): Buffer {
  const buf = Buffer.alloc(24);
  buf.writeUInt32BE(24, 0);
  buf.write("ftyp", 4);
  buf.write(brand.slice(0, 4).padEnd(4, " "), 8);
  buf.writeUInt32BE(0, 12);
  buf.write(brand.slice(0, 4).padEnd(4, " "), 16);
  buf.write("mp41", 20);
  return buf;
}

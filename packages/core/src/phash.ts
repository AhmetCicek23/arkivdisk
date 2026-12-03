/**
 * Difference hash (dHash) — native görüntü kütüphanesi yok.
 * Gri piksel tamponu veya basit 24-bit BMP üzerinden çalışır.
 * Benzer görseller ≠ birebir mükerrer; otomatik silme yok.
 */

export type GrayImage = {
  width: number;
  height: number;
  /** satır-major, 0–255 */
  pixels: Uint8Array;
};

/** 9x8 gri örneklemeye indirger (dHash için). */
export function resizeGrayNearest(
  image: GrayImage,
  targetW: number,
  targetH: number,
): GrayImage {
  const out = new Uint8Array(targetW * targetH);
  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const sx = Math.min(
        image.width - 1,
        Math.floor((x / targetW) * image.width),
      );
      const sy = Math.min(
        image.height - 1,
        Math.floor((y / targetH) * image.height),
      );
      out[y * targetW + x] = image.pixels[sy * image.width + sx]!;
    }
  }
  return { width: targetW, height: targetH, pixels: out };
}

/** 64-bit dHash — sağdaki komşuya göre fark. */
export function dHash64(image: GrayImage): bigint {
  const small = resizeGrayNearest(image, 9, 8);
  let hash = 0n;
  let bit = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = small.pixels[y * 9 + x]!;
      const right = small.pixels[y * 9 + x + 1]!;
      if (left > right) hash |= 1n << bit;
      bit += 1n;
    }
  }
  return hash;
}

export function hammingDistance64(a: bigint, b: bigint): number {
  let x = a ^ b;
  let count = 0;
  while (x > 0n) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

export function dHashHex(image: GrayImage): string {
  return dHash64(image).toString(16).padStart(16, "0");
}

export interface SimilarImageCandidate {
  id: string;
  path: string;
  hash: bigint | string;
}

export interface SimilarityGroup {
  id: string;
  threshold: number;
  members: SimilarImageCandidate[];
}

/**
 * Eşik altında Hamming mesafesi olan adayları gruplar.
 * Union-find benzeri basit kümeleme.
 */
export function groupSimilarByDHash(
  candidates: SimilarImageCandidate[],
  threshold: number,
): SimilarityGroup[] {
  const n = candidates.length;
  if (n === 0) return [];

  const hashes = candidates.map((c) =>
    typeof c.hash === "bigint" ? c.hash : BigInt(`0x${c.hash}`),
  );
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (hammingDistance64(hashes[i]!, hashes[j]!) <= threshold) {
        union(i, j);
      }
    }
  }

  const buckets = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const list = buckets.get(r) ?? [];
    list.push(i);
    buckets.set(r, list);
  }

  const groups: SimilarityGroup[] = [];
  for (const idxs of buckets.values()) {
    if (idxs.length < 2) continue;
    const members = idxs.map((i) => candidates[i]!);
    const id = members
      .map((m) => m.id)
      .sort()
      .join("|")
      .slice(0, 32);
    groups.push({ id, threshold, members });
  }
  return groups;
}

/** 24-bit sıkıştırmasız BMP → gri görüntü. */
export function grayFromBmp24(buf: Buffer): GrayImage {
  if (buf.toString("ascii", 0, 2) !== "BM") {
    throw new Error("Geçersiz BMP.");
  }
  const dataOffset = buf.readUInt32LE(10);
  const width = buf.readInt32LE(18);
  const height = buf.readInt32LE(22);
  const bits = buf.readUInt16LE(28);
  if (bits !== 24) throw new Error("Yalnızca 24-bit BMP desteklenir.");
  const absH = Math.abs(height);
  const rowSize = Math.floor((width * 24 + 31) / 32) * 4;
  const pixels = new Uint8Array(width * absH);
  const bottomUp = height > 0;
  for (let row = 0; row < absH; row++) {
    const srcRow = bottomUp ? absH - 1 - row : row;
    const rowStart = dataOffset + srcRow * rowSize;
    for (let x = 0; x < width; x++) {
      const i = rowStart + x * 3;
      const b = buf[i]!;
      const g = buf[i + 1]!;
      const r = buf[i + 2]!;
      pixels[row * width + x] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    }
  }
  return { width, height: absH, pixels };
}

/** Test/fixture için basit 24-bit BMP üretir. */
export function encodeBmp24(image: GrayImage): Buffer {
  const { width, height, pixels } = image;
  const rowSize = Math.floor((width * 24 + 31) / 32) * 4;
  const pixelBytes = rowSize * height;
  const fileSize = 54 + pixelBytes;
  const buf = Buffer.alloc(fileSize);
  buf.write("BM", 0);
  buf.writeUInt32LE(fileSize, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22); // bottom-up
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(pixelBytes, 34);
  for (let y = 0; y < height; y++) {
    const srcY = height - 1 - y;
    const rowStart = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const g = pixels[srcY * width + x]!;
      const i = rowStart + x * 3;
      buf[i] = g;
      buf[i + 1] = g;
      buf[i + 2] = g;
    }
  }
  return buf;
}

export function solidGray(width: number, height: number, value: number): GrayImage {
  return {
    width,
    height,
    pixels: Uint8Array.from({ length: width * height }, () => value & 255),
  };
}

/** Soldan sağa azalan gradyan — dHash bitlerini doldurur (sol > sağ). */
export function gradientGray(width: number, height: number): GrayImage {
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      pixels[y * width + x] = Math.round(
        (1 - x / Math.max(1, width - 1)) * 255,
      );
    }
  }
  return { width, height, pixels };
}

/** Dikey şeritler — gradyandan belirgin farklı dHash. */
export function stripesGray(width: number, height: number): GrayImage {
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      pixels[y * width + x] = Math.floor(x / 4) % 2 === 0 ? 255 : 0;
    }
  }
  return { width, height, pixels };
}

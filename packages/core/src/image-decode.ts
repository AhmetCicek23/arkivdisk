import path from "node:path";
import { readFile } from "node:fs/promises";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import {
  grayFromBmp24,
  type GrayImage,
  encodeBmp24,
  gradientGray,
  stripesGray,
} from "./phash.js";

function rgbaToGray(
  width: number,
  height: number,
  data: Uint8Array | Buffer,
): GrayImage {
  const pixels = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < width * height; i++, p += 4) {
    const r = data[p]!;
    const g = data[p + 1]!;
    const b = data[p + 2]!;
    pixels[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }
  return { width, height, pixels };
}

export function grayFromJpegBuffer(buf: Buffer): GrayImage {
  const decoded = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
  return rgbaToGray(decoded.width, decoded.height, decoded.data);
}

export function grayFromPngBuffer(buf: Buffer): GrayImage {
  const png = PNG.sync.read(buf);
  return rgbaToGray(png.width, png.height, png.data);
}

export function encodeJpegGray(image: GrayImage, quality = 85): Buffer {
  const data = Buffer.alloc(image.width * image.height * 4);
  for (let i = 0; i < image.pixels.length; i++) {
    const g = image.pixels[i]!;
    const o = i * 4;
    data[o] = g;
    data[o + 1] = g;
    data[o + 2] = g;
    data[o + 3] = 255;
  }
  return jpeg.encode(
    { data, width: image.width, height: image.height },
    quality,
  ).data;
}

export function encodePngGray(image: GrayImage): Buffer {
  const png = new PNG({ width: image.width, height: image.height });
  for (let i = 0; i < image.pixels.length; i++) {
    const g = image.pixels[i]!;
    const o = i * 4;
    png.data[o] = g;
    png.data[o + 1] = g;
    png.data[o + 2] = g;
    png.data[o + 3] = 255;
  }
  return PNG.sync.write(png);
}

export async function loadGrayImage(filePath: string): Promise<GrayImage> {
  const ext = path.extname(filePath).toLowerCase();
  const buf = await readFile(filePath);
  if (ext === ".bmp") return grayFromBmp24(buf);
  if (ext === ".jpg" || ext === ".jpeg") return grayFromJpegBuffer(buf);
  if (ext === ".png") return grayFromPngBuffer(buf);
  // magic bytes
  if (buf[0] === 0xff && buf[1] === 0xd8) return grayFromJpegBuffer(buf);
  if (buf[0] === 0x89 && buf[1] === 0x50) return grayFromPngBuffer(buf);
  if (buf.toString("ascii", 0, 2) === "BM") return grayFromBmp24(buf);
  throw new Error(`Desteklenmeyen görüntü: ${ext || "bilinmeyen"}`);
}

export function isDecodableImagePath(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return [".bmp", ".jpg", ".jpeg", ".png"].includes(ext);
}

/** Fixture üretimi yardımcıları. */
export {
  encodeBmp24,
  gradientGray,
  stripesGray,
};

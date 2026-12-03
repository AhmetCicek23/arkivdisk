import { readFile } from "node:fs/promises";
import exifr from "exifr";

export interface PhotoExif {
  dateTaken: string | null;
  dateTakenYear: number | null;
  dateTakenMonth: number | null;
  cameraMake: string | null;
  cameraModel: string | null;
  lensModel: string | null;
  orientation: number | null;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  software: string | null;
  raw: Record<string, unknown>;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return null;
}

/** JPEG/TIFF/HEIC vb. için zengin EXIF (exifr). */
export async function readPhotoExif(
  filePathOrBuffer: string | Buffer,
): Promise<PhotoExif> {
  const empty: PhotoExif = {
    dateTaken: null,
    dateTakenYear: null,
    dateTakenMonth: null,
    cameraMake: null,
    cameraModel: null,
    lensModel: null,
    orientation: null,
    gpsLatitude: null,
    gpsLongitude: null,
    software: null,
    raw: {},
  };

  try {
    // Node 26 + exifr dosya yolu ile fstat options hatası verebiliyor; Buffer kullan.
    const input =
      typeof filePathOrBuffer === "string"
        ? await readFile(filePathOrBuffer)
        : filePathOrBuffer;

    const parsed = (await exifr.parse(input, {
      pick: [
        "DateTimeOriginal",
        "CreateDate",
        "ModifyDate",
        "Make",
        "Model",
        "LensModel",
        "Orientation",
        "latitude",
        "longitude",
        "Software",
      ],
      translateKeys: true,
      reviveValues: true,
    })) as Record<string, unknown> | undefined;

    if (!parsed) return empty;

    const dateTaken =
      toIso(parsed.DateTimeOriginal) ||
      toIso(parsed.CreateDate) ||
      toIso(parsed.ModifyDate);

    let year: number | null = null;
    let month: number | null = null;
    if (dateTaken) {
      const d = new Date(dateTaken);
      year = d.getUTCFullYear();
      month = d.getUTCMonth() + 1;
    }

    return {
      dateTaken,
      dateTakenYear: year,
      dateTakenMonth: month,
      cameraMake: parsed.Make != null ? String(parsed.Make) : null,
      cameraModel: parsed.Model != null ? String(parsed.Model) : null,
      lensModel: parsed.LensModel != null ? String(parsed.LensModel) : null,
      orientation:
        typeof parsed.Orientation === "number" ? parsed.Orientation : null,
      gpsLatitude:
        typeof parsed.latitude === "number" ? parsed.latitude : null,
      gpsLongitude:
        typeof parsed.longitude === "number" ? parsed.longitude : null,
      software: parsed.Software != null ? String(parsed.Software) : null,
      raw: parsed,
    };
  } catch {
    return empty;
  }
}

/**
 * Fotoğraf klasör şablonu:
 * Fotograflar/YYYY/MM  veya  Fotograflar/Kamera/Make-Model  (tercih: tarih öncelikli)
 */
export function photoCategoryFolder(
  exif: PhotoExif,
  options?: { byCamera?: boolean },
): string {
  if (options?.byCamera && (exif.cameraMake || exif.cameraModel)) {
    const cam = [exif.cameraMake, exif.cameraModel]
      .filter(Boolean)
      .join("-")
      .replace(/[<>:"/\\|?*]/g, "_");
    return `Fotograflar/Kamera/${cam || "Bilinmeyen"}`;
  }
  if (exif.dateTakenYear && exif.dateTakenMonth) {
    const mm = String(exif.dateTakenMonth).padStart(2, "0");
    return `Fotograflar/${exif.dateTakenYear}/${mm}`;
  }
  if (exif.dateTakenYear) {
    return `Fotograflar/${exif.dateTakenYear}`;
  }
  return "Fotograflar";
}

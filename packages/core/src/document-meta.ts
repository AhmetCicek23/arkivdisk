import { open } from "node:fs/promises";
import path from "node:path";

export interface DocumentMeta {
  format: string | null;
  titleHint: string | null;
  pageOrPartHint: number | null;
  contentHints: string[];
  notes: string[];
}

const DOC_EXT = new Set([".pdf", ".doc", ".docx", ".odt", ".rtf", ".txt", ".md"]);

/**
 * Hafif belge metadata — OCR yok.
 * PDF: %PDF + Title/Pages ipuçları; DOCX: ZIP + Content_Types; DOC: OLE imza.
 */
export async function readDocumentMeta(filePath: string): Promise<DocumentMeta> {
  const notes: string[] = [];
  const contentHints: string[] = [];
  const ext = path.extname(filePath).toLowerCase();
  const result: DocumentMeta = {
    format: DOC_EXT.has(ext) ? ext.slice(1) : null,
    titleHint: null,
    pageOrPartHint: null,
    contentHints,
    notes,
  };

  let handle;
  try {
    handle = await open(filePath, "r");
    const st = await handle.stat();
    const scanSize = Math.min(st.size, 256 * 1024);
    const buf = Buffer.alloc(scanSize);
    await handle.read(buf, 0, scanSize, 0);

    if (buf.length >= 5 && buf.toString("ascii", 0, 5) === "%PDF-") {
      result.format = "pdf";
      notes.push(`PDF ${buf.toString("ascii", 5, 8).trim() || "?"}`.trim());
      const text = buf.toString("latin1");
      const title = matchPdfInfo(text, "Title");
      if (title) {
        result.titleHint = title;
        contentHints.push(`title:${title}`);
      }
      const pages = text.match(/\/Count\s+(\d+)/);
      if (pages) {
        result.pageOrPartHint = Number(pages[1]);
        contentHints.push(`pages~${pages[1]}`);
      }
      const author = matchPdfInfo(text, "Author");
      if (author) contentHints.push(`author:${author}`);
      // basit anahtar kelime ipuçları (OCR değil)
      for (const kw of ["Invoice", "Fatura", "Sözleşme", "Contract", "Report", "Rapor"]) {
        if (text.toLowerCase().includes(kw.toLowerCase())) {
          contentHints.push(`kw:${kw}`);
        }
      }
      return result;
    }

    if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
      // ZIP — DOCX/ODT
      const ascii = buf.toString("latin1");
      if (ascii.includes("word/document.xml") || ascii.includes("wordprocessingml")) {
        result.format = "docx";
        notes.push("OOXML Word (ZIP) imzası");
        contentHints.push("ooxml:word");
        if (ascii.includes("docProps/core.xml")) contentHints.push("has:core-props");
        return result;
      }
      if (ascii.includes("mimetypeapplication/vnd.oasis.opendocument.text") || ascii.includes("content.xml")) {
        result.format = result.format || "odt";
        notes.push("ODT/ZIP benzeri konteyner");
        contentHints.push("opendocument:text?");
        return result;
      }
      result.format = result.format || "zip-container";
      notes.push("ZIP konteyner; Word içeriği doğrulanamadı (iskelet).");
      return result;
    }

    // OLE Compound File (eski .doc)
    if (
      buf.length >= 8 &&
      buf[0] === 0xd0 &&
      buf[1] === 0xcf &&
      buf[2] === 0x11 &&
      buf[3] === 0xe0
    ) {
      result.format = "doc";
      notes.push("OLE Compound (.doc) imzası");
      contentHints.push("ole:compound");
      return result;
    }

    if (ext === ".rtf" || (buf.length >= 5 && buf.toString("ascii", 0, 5) === "{\\rtf")) {
      result.format = "rtf";
      notes.push("RTF başlangıcı");
      return result;
    }

    if (ext === ".txt" || ext === ".md") {
      result.format = ext.slice(1);
      const sample = buf.toString("utf8").slice(0, 200).replace(/\s+/g, " ").trim();
      if (sample) contentHints.push(`text:${sample.slice(0, 80)}`);
      notes.push("Düz metin örneği (OCR yok)");
      return result;
    }

    if (DOC_EXT.has(ext)) {
      notes.push("Uzantı belge; içerik imzası tanınmadı.");
    }
  } catch (err) {
    notes.push(err instanceof Error ? err.message : String(err));
  } finally {
    await handle?.close().catch(() => undefined);
  }

  return result;
}

function matchPdfInfo(text: string, key: string): string | null {
  // /Title (....) veya /Title <hex>
  const paren = text.match(new RegExp(`/${key}\\s*\\(([^\\\\)]*(?:\\\\.[^\\\\)]*)*)\\)`));
  if (paren?.[1]) {
    return paren[1]
      .replace(/\\n/g, " ")
      .replace(/\\([()\\])/g, "$1")
      .trim()
      .slice(0, 120) || null;
  }
  return null;
}

export function isDocumentPath(filePath: string): boolean {
  return DOC_EXT.has(path.extname(filePath).toLowerCase());
}

/** Minimal %PDF fixture (test). */
export function encodeMinimalPdf(title = "Test Belge"): Buffer {
  const body = `%PDF-1.4
1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj
2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj
3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>endobj
4 0 obj<< /Title (${title}) /Author (DiskYonetimi) >>endobj
trailer<< /Root 1 0 R /Info 4 0 R >>
%%EOF
`;
  return Buffer.from(body, "latin1");
}

/** Minimal DOCX-like ZIP with word/document.xml local header name visible. */
export function encodeMinimalDocxStub(): Buffer {
  // Local file header for "word/document.xml" (empty file) — enough for string sniff
  const name = Buffer.from("word/document.xml", "utf8");
  const header = Buffer.alloc(30 + name.length);
  header.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt16LE(0, 12);
  header.writeUInt32LE(0, 14); // crc
  header.writeUInt32LE(0, 18); // comp size
  header.writeUInt32LE(0, 22); // uncomp
  header.writeUInt16LE(name.length, 26);
  header.writeUInt16LE(0, 28);
  name.copy(header, 30);
  const extra = Buffer.from("[Content_Types].xml wordprocessingml", "utf8");
  return Buffer.concat([header, extra]);
}

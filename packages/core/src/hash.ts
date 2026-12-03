import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";

const DEFAULT_CHUNK = 1024 * 1024; // 1 MiB

export async function sha256File(
  filePath: string,
  options?: { chunkSize?: number; signal?: AbortSignal },
): Promise<string> {
  const chunkSize = options?.chunkSize ?? DEFAULT_CHUNK;
  const hash = createHash("sha256");
  const signal = options?.signal;

  await using handle = await open(filePath, "r");
  const buffer = Buffer.allocUnsafe(chunkSize);
  let position = 0;

  for (;;) {
    if (signal?.aborted) {
      throw new Error("Hash işlemi iptal edildi.");
    }
    const { bytesRead } = await handle.read(buffer, 0, chunkSize, position);
    if (bytesRead === 0) break;
    hash.update(buffer.subarray(0, bytesRead));
    position += bytesRead;
  }

  return hash.digest("hex");
}

/** Küçük buffer’lar / test için. */
export function sha256Buffer(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

export function createSha256Stream(filePath: string) {
  return createReadStream(filePath, { highWaterMark: DEFAULT_CHUNK });
}

import { constants } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface LoadOptions {
  baseDir: string;
  remote: boolean;
  maxBytes: number;
}

const FETCH_TIMEOUT = 5000;

/**
 * Load the image bytes for an `href`: a local path, `file:` URL, `data:`
 * URI or (when allowed) an http(s) URL. Returns `undefined` when the image
 * can't be loaded, so the renderer falls back to text.
 */
export async function loadImage(
  href: string,
  options: LoadOptions
): Promise<Uint8Array | undefined> {
  try {
    if (/^data:/i.test(href)) return fromDataUri(href, options.maxBytes);
    if (/^https?:/i.test(href)) {
      return options.remote
        ? await fetchImage(href, options.maxBytes)
        : undefined;
    }
    // Other URL schemes. Single letters are Windows drive letters.
    if (/^[a-z][a-z\d+.-]+:/i.test(href) && !/^file:/i.test(href)) {
      return undefined;
    }
    const path = /^file:/i.test(href)
      ? fileURLToPath(href)
      : resolve(options.baseDir, decodeURI(href));
    return await readLocalFile(path, options.maxBytes);
  } catch {
    return undefined;
  }
}

// Don't block on FIFOs. Not defined on Windows, which has no FIFOs.
const OPEN_FLAGS = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0);

/**
 * Read a regular file of at most `maxBytes`. Devices, FIFOs and procfs
 * files report a size of 0 but can be endless, so only regular files are
 * read, and never more than `maxBytes`, whatever their size claims.
 */
async function readLocalFile(
  path: string,
  maxBytes: number
): Promise<Uint8Array | undefined> {
  // Opening a FIFO waits for a writer, so check before opening too.
  if (!(await stat(path)).isFile()) return undefined;
  const file = await open(path, OPEN_FLAGS);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > maxBytes) return undefined;
    // One byte extra to notice a file that has grown past the limit.
    const buffer = Buffer.alloc(Math.min(info.size, maxBytes) + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(
        buffer,
        length,
        buffer.length - length
      );
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    return length > maxBytes ? undefined : buffer.subarray(0, length);
  } finally {
    await file.close();
  }
}

function fromDataUri(href: string, maxBytes: number): Uint8Array | undefined {
  const base64 = /^data:[^,]*;base64,(.*)$/is.exec(href)?.[1];
  if (!base64 || base64.length * 0.75 > maxBytes) return undefined;
  return Buffer.from(base64, 'base64');
}

async function fetchImage(
  href: string,
  maxBytes: number
): Promise<Uint8Array | undefined> {
  const response = await fetch(href, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT)
  });
  if (!response.ok) return undefined;
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    return undefined;
  }
  return await readBody(response, maxBytes);
}

/**
 * Read a response body of at most `maxBytes`, stopping as soon as it is
 * larger. `content-length` can be missing or wrong, so it isn't trusted.
 */
async function readBody(
  response: Response,
  maxBytes: number
): Promise<Uint8Array | undefined> {
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > maxBytes) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, length);
}

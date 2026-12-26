import { GM_xmlhttpRequest } from '$';

const REFERER = 'https://www.pixiv.net';
const TRAILER_BYTES = 64 * 1024;
const CHUNK_SIZE = 300 * 1024;
const MAX_OUTSTANDING = 2;

interface ZipEntry {
  name: string;
  offset: number;
  compressedSize: number;
  uncompressedSize: number;
  method: number;
}

interface GmResponse {
  status: number;
  response: ArrayBuffer;
  responseHeaders: string;
}

export class UnsupportedZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedZipError';
  }
}

function createAbortError() {
  return new DOMException('Aborted', 'AbortError');
}

function request(
  url: string,
  option: {
    method?: string;
    headers?: Record<string, string>;
    signal?: AbortSignal;
    onProgress?: (loaded: number, total: number) => void;
  } = {}
): Promise<GmResponse> {
  const { signal } = option;

  if (signal?.aborted) return Promise.reject(createAbortError());

  return new Promise<GmResponse>((resolve, reject) => {
    const req = GM_xmlhttpRequest({
      url,
      method: option.method ?? 'GET',
      responseType: 'arraybuffer',
      headers: {
        referer: REFERER,
        ...option.headers
      },
      onprogress(res) {
        if (res.total > 0) option.onProgress?.(res.loaded, res.total);
      },
      onload(res) {
        if (res.status < 200 || res.status >= 300) {
          reject(new Error(`Range request failed: ${res.status}`));
          return;
        }

        resolve({
          status: res.status,
          response: res.response as ArrayBuffer,
          responseHeaders: res.responseHeaders ?? ''
        });
      },
      onerror() {
        reject(new Error('Failed to fetch ugoira zip.'));
      },
      ontimeout() {
        reject(new Error('Timeout when fetching ugoira zip.'));
      }
    });

    signal?.addEventListener(
      'abort',
      () => {
        req.abort();
        reject(createAbortError());
      },
      { once: true }
    );
  });
}

function getHeader(headers: string, name: string): string | undefined {
  const lower = name.toLowerCase();

  for (const line of headers.split(/\r?\n/)) {
    const index = line.indexOf(':');
    if (index === -1) continue;

    if (line.slice(0, index).trim().toLowerCase() === lower) {
      return line.slice(index + 1).trim();
    }
  }
}

function parseContentRange(value: string | undefined) {
  if (!value) return;

  const match = value.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
  if (!match) return;

  return {
    start: Number(match[1]),
    end: Number(match[2]),
    total: match[3] === '*' ? undefined : Number(match[3])
  };
}

async function getContentLength(url: string, signal?: AbortSignal): Promise<number | undefined> {
  try {
    const res = await request(url, { method: 'HEAD', signal });
    const length = Number(getHeader(res.responseHeaders, 'content-length'));
    return length > 0 ? length : undefined;
  } catch {
    return undefined;
  }
}

interface TailResult {
  total: number;
  start: number;
  data: ArrayBuffer;
  full: boolean;
}

async function readTail(
  url: string,
  total: number | undefined,
  signal?: AbortSignal,
  onProgress?: (loaded: number, total: number) => void
): Promise<TailResult> {
  const start = total === undefined ? undefined : Math.max(0, total - TRAILER_BYTES);
  const headers: Record<string, string> =
    start === undefined
      ? { Range: `bytes=-${TRAILER_BYTES}` }
      : { Range: `bytes=${start}-${total! - 1}` };

  const res = await request(url, { headers, signal, onProgress });

  if (res.status === 200) {
    return {
      total: res.response.byteLength,
      start: 0,
      data: res.response,
      full: true
    };
  }

  const range = parseContentRange(getHeader(res.responseHeaders, 'content-range'));
  const realTotal = range?.total ?? total;
  const realStart = range?.start ?? start ?? 0;

  if (!realTotal) throw new UnsupportedZipError('Unable to determine ugoira zip length.');

  return {
    total: realTotal,
    start: realStart,
    data: res.response,
    full: realStart === 0 && res.response.byteLength === realTotal
  };
}

function findEocd(view: DataView) {
  for (let i = view.byteLength - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) return i;
  }

  return -1;
}

function findCentralDirectoryOffset(tail: TailResult): number {
  const view = new DataView(tail.data);
  const eocd = findEocd(view);
  if (eocd === -1) return tail.start + tail.data.byteLength;

  return view.getUint32(eocd + 16, true);
}

async function readCentralDirectory(
  url: string,
  tail: TailResult,
  signal?: AbortSignal
): Promise<Map<string, ZipEntry>> {
  const view = new DataView(tail.data);
  const eocd = findEocd(view);

  if (eocd === -1) {
    throw new UnsupportedZipError('End of central directory not found in zip tail.');
  }

  const count = view.getUint16(eocd + 10, true);
  const size = view.getUint32(eocd + 12, true);
  const offset = view.getUint32(eocd + 16, true);

  if (count === 0) return new Map();

  let cdData: ArrayBuffer;

  if (offset >= tail.start && offset + size <= tail.start + tail.data.byteLength) {
    cdData = tail.data.slice(offset - tail.start, offset - tail.start + size);
  } else {
    const res = await request(url, {
      headers: { Range: `bytes=${offset}-${offset + size - 1}` },
      signal
    });

    if (res.status === 200) {
      cdData = res.response.slice(offset, offset + size);
    } else {
      cdData = res.response;
    }
  }

  const cdView = new DataView(cdData);
  const decoder = new TextDecoder();
  const entries = new Map<string, ZipEntry>();
  let p = 0;

  for (let i = 0; i < count; i++) {
    if (p + 46 > cdView.byteLength) throw new UnsupportedZipError('Invalid central directory.');

    if (cdView.getUint32(p, true) !== 0x02014b50) {
      throw new UnsupportedZipError('Invalid central directory signature.');
    }

    const method = cdView.getUint16(p + 10, true);
    const compressedSize = cdView.getUint32(p + 20, true);
    const uncompressedSize = cdView.getUint32(p + 24, true);
    const nameLength = cdView.getUint16(p + 28, true);
    const extraLength = cdView.getUint16(p + 30, true);
    const commentLength = cdView.getUint16(p + 32, true);
    const localOffset = cdView.getUint32(p + 42, true);

    if (nameLength === 0 || p + 46 + nameLength > cdView.byteLength) {
      throw new UnsupportedZipError('Invalid central directory file name.');
    }

    const name = decoder.decode(new Uint8Array(cdData, p + 46, nameLength));
    entries.set(name, {
      name,
      offset: localOffset,
      compressedSize,
      uncompressedSize,
      method
    });

    p += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

interface LocalHeader {
  dataStart: number;
  dataEnd: number;
}

function readLocalHeader(
  buffer: Uint8Array,
  entry: ZipEntry,
  contiguous: number
): LocalHeader | undefined {
  if (entry.offset + 30 > contiguous) return;

  const view = new DataView(buffer.buffer, buffer.byteOffset + entry.offset, 30);
  if (view.getUint32(0, true) !== 0x04034b50) {
    throw new UnsupportedZipError('Invalid local file header signature.');
  }

  const nameLength = view.getUint16(26, true);
  const extraLength = view.getUint16(28, true);
  const dataStart = entry.offset + 30 + nameLength + extraLength;

  return {
    dataStart,
    dataEnd: dataStart + entry.compressedSize
  };
}

interface FetchChunk {
  offset: number;
  data: ArrayBuffer;
  full: boolean;
}

async function* fetchChunks(
  url: string,
  dataEnd: number,
  signal?: AbortSignal,
  onProgress?: (loaded: number) => void
): AsyncGenerator<FetchChunk> {
  interface InFlight {
    offset: number;
    length: number;
    promise: Promise<FetchChunk>;
  }

  const inFlight: InFlight[] = [];
  let next = 0;
  let downloaded = 0;

  while (next < dataEnd || inFlight.length > 0) {
    while (next < dataEnd && inFlight.length < MAX_OUTSTANDING) {
      const offset = next;
      const length = Math.min(CHUNK_SIZE, dataEnd - offset);
      next += length;

      const promise = request(url, {
        headers: { Range: `bytes=${offset}-${offset + length - 1}` },
        signal
      }).then((res) => {
        if (res.status === 200) {
          return { offset: 0, data: res.response, full: true };
        }

        downloaded += res.response.byteLength;
        onProgress?.(downloaded);
        return { offset, data: res.response, full: false };
      });

      // 避免落败的 Promise 产生未处理的 rejection。
      promise.catch(() => {});
      inFlight.push({ offset, length, promise });
    }

    if (inFlight.length === 0) break;

    const settled = await Promise.race(
      inFlight.map((item, index) => item.promise.then((chunk) => ({ chunk, index })))
    );

    inFlight.splice(settled.index, 1);
    yield settled.chunk;

    if (settled.chunk.full) {
      break;
    }
  }
}

async function inflateRawBytes(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new UnsupportedZipError('Compressed zip entries require DecompressionStream.');
  }

  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    }
  });
  const stream = source.pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * 从完整 ZIP 数据中提取指定文件，支持 store 和 deflate 两种压缩方式。
 * 用于 ugoira 整包下载后的解帧，以及流式读取失败时的回退。
 */
export async function extractZipFiles(
  buffer: ArrayBuffer,
  names: Iterable<string>,
  signal?: AbortSignal
): Promise<Map<string, Uint8Array>> {
  signal?.throwIfAborted();

  const view = new DataView(buffer);
  const eocd = findEocd(view);

  if (eocd === -1) {
    throw new UnsupportedZipError('End of central directory not found in zip data.');
  }

  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);

  if (cdOffset + cdSize > buffer.byteLength) {
    throw new UnsupportedZipError('Invalid central directory.');
  }

  const tail: TailResult = {
    total: buffer.byteLength,
    start: 0,
    data: buffer,
    full: true
  };
  const entries = await readCentralDirectory('', tail, signal);
  const wanted = new Set(names);
  const bytes = new Uint8Array(buffer);
  const files = new Map<string, Uint8Array>();

  for (const entry of entries.values()) {
    if (!wanted.has(entry.name)) continue;

    signal?.throwIfAborted();

    const local = readLocalHeader(bytes, entry, bytes.byteLength);
    if (!local || local.dataEnd > bytes.byteLength) {
      throw new UnsupportedZipError('Ugoira zip data is incomplete.');
    }

    const raw = bytes.slice(local.dataStart, local.dataEnd);

    if (entry.method === 0) {
      files.set(entry.name, raw);
    } else if (entry.method === 8) {
      files.set(entry.name, await inflateRawBytes(raw));
    } else {
      throw new UnsupportedZipError(`Unsupported zip compression method: ${entry.method}.`);
    }
  }

  return files;
}

export interface StreamingZipOptions {
  url: string;
  signal?: AbortSignal;
  onProgress?: (progress: number) => void;
  onContiguous?: (contiguous: number) => void;
  /** 某个文件的数据已经完整可用 */
  onEntryReady: (entry: ZipEntry, data: Uint8Array) => void | Promise<void>;
}

export async function streamStoredZip(option: StreamingZipOptions): Promise<void> {
  const { url, signal, onProgress, onContiguous, onEntryReady } = option;

  const length = await getContentLength(url, signal);
  const tail = await readTail(url, length, signal, (loaded, total) => {
    onProgress?.(Math.min(99, Math.floor((loaded / total) * 5)));
  });

  const entries = await readCentralDirectory(url, tail, signal);

  // Pixiv 的 ugoira zip 使用 store 模式；压缩格式由 extractZipFiles 使用 DecompressionStream 回退处理。
  for (const entry of entries.values()) {
    if (entry.method !== 0) {
      throw new UnsupportedZipError('Compressed ugoira zip is not supported by the stream reader.');
    }
  }

  // 服务器不支持 Range（或 ZIP 小于一个尾部块）时，尾块就是完整 ZIP。
  if (tail.full) {
    const buffer = new Uint8Array(tail.data);
    const contiguous = buffer.byteLength;

    for (const entry of entries.values()) {
      const local = readLocalHeader(buffer, entry, contiguous);
      if (!local || local.dataEnd > contiguous) {
        throw new UnsupportedZipError('Ugoira zip data is incomplete.');
      }

      await onEntryReady(entry, buffer.slice(local.dataStart, local.dataEnd));
    }

    onProgress?.(100);
    return;
  }

  const buffer = new Uint8Array(tail.total);
  buffer.set(new Uint8Array(tail.data), tail.start);

  // 尾部数据已经在 buffer 里，但它和文件头之间还有空洞，连续可用长度从 0 开始。
  let contiguous = 0;
  const total = tail.total;
  const dataEnd = Math.max(0, Math.min(total, findCentralDirectoryOffset(tail)));
  const ready = new Set<string>();
  const received = new Map<number, number>();

  if (tail.data.byteLength > 0) {
    received.set(tail.start, tail.data.byteLength);
  }

  const flush = async () => {
    for (const entry of entries.values()) {
      if (ready.has(entry.name)) continue;

      const local = readLocalHeader(buffer, entry, contiguous);
      if (!local || local.dataEnd > contiguous) continue;

      ready.add(entry.name);
      const data = buffer.slice(local.dataStart, local.dataEnd);
      await onEntryReady(entry, data);
    }
  };

  await flush();

  let baseContiguous = contiguous;

  const advanceContiguous = () => {
    let progressed = true;

    while (progressed) {
      progressed = false;
      const length = received.get(contiguous);

      if (length !== undefined) {
        received.delete(contiguous);
        contiguous += length;
        progressed = true;
      }
    }

    if (contiguous !== baseContiguous) {
      baseContiguous = contiguous;
      onContiguous?.(contiguous);
      onProgress?.(Math.min(99, Math.floor((contiguous / total) * 96) + 3));
    }
  };

  for await (const chunk of fetchChunks(url, dataEnd, signal)) {
    const bytes = new Uint8Array(chunk.data);

    if (chunk.full) {
      buffer.set(bytes, 0);
      contiguous = Math.max(contiguous, bytes.byteLength);
      onContiguous?.(contiguous);
      onProgress?.(99);
      await flush();
      break;
    }

    buffer.set(bytes, chunk.offset);
    received.set(chunk.offset, bytes.byteLength);
    advanceContiguous();
    await flush();
  }

  // 兜底：某些 zip 的中央目录与数据区间有空洞，再尝试一次。
  await flush();

  onContiguous?.(contiguous);
}

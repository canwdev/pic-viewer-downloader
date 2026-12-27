import { GM_xmlhttpRequest } from '$';
import { RequestError } from '@/lib/error';
import { logger } from '@/lib/logger';

interface CacheEntry {
  blob: Blob;
  size: number;
  lastUsed: number;
}

const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<Blob>>();
const progressListeners = new Map<string, Set<(progress: number) => void>>();

const DEFAULT_TIMEOUT = 60_000;

function addProgressListener(url: string, listener: (progress: number) => void) {
  let listeners = progressListeners.get(url);

  if (!listeners) {
    listeners = new Set();
    progressListeners.set(url, listeners);
  }

  listeners.add(listener);
}

function emitProgress(url: string, progress: number) {
  progressListeners.get(url)?.forEach((listener) => listener(progress));
}


/** 预览缓存最多占用的内存，单位字节 */
const MAX_CACHE_BYTES = 96 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 256;

let totalBytes = 0;
let clock = 0;

function evictIfNeeded() {
  while (cache.size > MAX_CACHE_ENTRIES || totalBytes > MAX_CACHE_BYTES) {
    let oldestKey: string | undefined;
    let oldestValue = Infinity;

    for (const [key, entry] of cache) {
      if (entry.lastUsed < oldestValue) {
        oldestValue = entry.lastUsed;
        oldestKey = key;
      }
    }

    if (oldestKey === undefined) break;

    const entry = cache.get(oldestKey)!;
    cache.delete(oldestKey);
    totalBytes -= entry.size;
  }
}

export function getPendingBlob(url: string): Promise<Blob> | undefined {
  return pending.get(url);
}

export function getCachedBlob(url: string): Blob | undefined {
  const entry = cache.get(url);
  if (!entry) return;

  entry.lastUsed = ++clock;
  return entry.blob;
}

export function setCachedBlob(url: string, blob: Blob) {
  if (!blob.size) return;

  const previous = cache.get(url);
  if (previous) {
    totalBytes -= previous.size;
    cache.delete(url);
  }

  // 单个文件超过缓存上限时不缓存，避免一个文件清空整个缓存。
  if (blob.size > MAX_CACHE_BYTES) return;

  cache.set(url, {
    blob,
    size: blob.size,
    lastUsed: ++clock
  });
  totalBytes += blob.size;

  evictIfNeeded();
}

export function clearResourceCache() {
  cache.clear();
  totalBytes = 0;
  pending.clear();
  progressListeners.clear();
}

function createAbortError() {
  return new DOMException('Aborted', 'AbortError');
}

const DEFAULT_REFERER = 'https://www.pixiv.net';

function buildRequestHeaders(headers?: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = { referer: DEFAULT_REFERER };
  if (!headers) return result;

  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'referer') delete result.referer;
    result[key] = value;
  }
  return result;
}

function requestBlob(
  url: string,
  onProgress?: (progress: number) => void,
  signal?: AbortSignal,
  timeout: number | null = DEFAULT_TIMEOUT,
  headers?: Record<string, string>
): Promise<Blob> {
  if (signal?.aborted) return Promise.reject(createAbortError());

  logger.info('Fetch resource:', url);

  return new Promise<Blob>((resolve, reject) => {
    const request = GM_xmlhttpRequest({
      url,
      method: 'GET',
      responseType: 'blob',
      timeout: timeout ?? undefined,
      headers: buildRequestHeaders(headers),
      onprogress(response) {
        if (response.total > 0) {
          onProgress?.(Math.floor((response.loaded / response.total) * 100));
        }
      },
      onload(response) {
        if (response.status < 200 || response.status >= 300) {
          reject(new RequestError(url, response.status));
          return;
        }

        const blob = response.response as Blob;
        if (!blob || !blob.size) {
          reject(new Error('Empty resource response.'));
          return;
        }

        emitProgress(url, 100);
        resolve(blob);
      },
      onerror() {
        reject(new Error('Failed to fetch resource.'));
      },
      ontimeout() {
        reject(new Error('Timeout when fetching resource.'));
      }
    });

    signal?.addEventListener(
      'abort',
      () => {
        request.abort();
        reject(createAbortError());
      },
      { once: true }
    );
  });
}

/** 让已有的请求也能被放弃，避免切换预览时白等旧请求。 */
function rejectOnAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;

  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(createAbortError());
      return;
    }

    const onAbort = () => reject(createAbortError());
    signal.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      }
    );
  });
}

export async function fetchBlob(
  url: string,
  option: {
    cache?: boolean;
    onProgress?: (progress: number) => void;
    signal?: AbortSignal;
    /** 超时时间，单位毫秒；传 null 表示不限制。默认 60 秒。 */
    timeout?: number | null;
    /** 请求头（例如站点 Referer），覆盖默认的 Pixiv Referer。 */
    headers?: Record<string, string>;
  } = {}
): Promise<Blob> {
  const { signal } = option;
  const useCache = option.cache ?? true;
  const timeout = option.timeout === undefined ? DEFAULT_TIMEOUT : option.timeout;

  signal?.throwIfAborted();

  if (useCache) {
    const cached = getCachedBlob(url);
    if (cached) {
      option.onProgress?.(100);
      return cached;
    }
  }

  if (option.onProgress) addProgressListener(url, option.onProgress);

  let promise = pending.get(url);
  if (!promise) {
    promise = requestBlob(
      url,
      (progress) => emitProgress(url, progress),
      signal,
      timeout,
      option.headers
    ).finally(() => {
      if (pending.get(url) === promise) pending.delete(url);
      progressListeners.delete(url);
    });
    pending.set(url, promise);
  }

  const blob = await rejectOnAbort(promise, signal);

  signal?.throwIfAborted();

  if (useCache) {
    const cached = getCachedBlob(url);
    if (!cached) setCachedBlob(url, blob);
  }

  return blob;
}

import JSZip from 'jszip';
import { logger } from '@/lib/logger';
import { fetchBlob } from '@/lib/downloader/resourceCache';
import type { UgoiraMeta } from '../types';
import { streamStoredZip, UnsupportedZipError } from './zipStream';

export interface UgoiraFrames {
  frames: (ImageBitmap | undefined)[];
  delays: number[];
  width: number;
  height: number;
  blobs: (Blob | undefined)[];
  complete: boolean;
}

export interface UgoiraLoadOption {
  /** 默认使用 meta.src（600x600 zip），开启原图预览时传 meta.originalSrc */
  source?: string;
  signal?: AbortSignal;
  onProgress?: (progress: number) => void;
  onFirstFrame?: (data: UgoiraFrames) => void;
  onFrame?: (index: number, data: UgoiraFrames) => void;
}

const CACHE_SIZE = 3;
const MAX_CACHE_FRAMES = 256;
const frameCache = new Map<string, UgoiraFrames>();
const pendingRequest = new Map<string, Promise<UgoiraFrames>>();
let cachedFrameCount = 0;

function createEmptyFrames(meta: UgoiraMeta): UgoiraFrames {
  return {
    frames: new Array<ImageBitmap | undefined>(meta.frames.length),
    delays: meta.frames.map((frame) => Math.max(Number(frame.delay) || 0, 0)),
    width: 0,
    height: 0,
    blobs: new Array<Blob | undefined>(meta.frames.length),
    complete: false
  };
}

function disposeFrames(data: UgoiraFrames) {
  data.frames.forEach((frame) => frame?.close());
  data.frames.length = 0;
  data.blobs.length = 0;
}

function cacheFrames(id: string, data: UgoiraFrames) {
  // 单个体积过大的动图不进入缓存，避免把正在播放的数据淘汰掉。
  if (data.frames.length > MAX_CACHE_FRAMES) return;

  frameCache.set(id, data);
  cachedFrameCount += data.frames.length;

  while (frameCache.size > CACHE_SIZE || cachedFrameCount > MAX_CACHE_FRAMES) {
    const [oldestId, oldest] = frameCache.entries().next().value!;
    frameCache.delete(oldestId);
    cachedFrameCount -= oldest.frames.length;
    disposeFrames(oldest);
  }
}

async function decodeFrame(
  index: number,
  blob: Blob,
  data: UgoiraFrames,
  option: UgoiraLoadOption,
  onFirstFrame: () => void
) {
  option.signal?.throwIfAborted();

  const bitmap = await createImageBitmap(blob);

  if (option.signal?.aborted) {
    bitmap.close();
    option.signal.throwIfAborted();
  }

  data.frames[index] = bitmap;
  data.blobs[index] = blob;

  if (!data.width || !data.height) {
    data.width = bitmap.width;
    data.height = bitmap.height;
  }

  if (index === 0) onFirstFrame();

  option.onFrame?.(index, data);
}

async function createFramesFromStream(
  meta: UgoiraMeta,
  source: string,
  option: UgoiraLoadOption
): Promise<UgoiraFrames> {
  const data = createEmptyFrames(meta);
  const frameIndex = new Map(meta.frames.map((frame, index) => [frame.file, index]));
  let firstFrameEmitted = false;

  const emitFirstFrame = () => {
    if (firstFrameEmitted) return;

    firstFrameEmitted = true;
    option.onFirstFrame?.(data);
  };

  try {
    await streamStoredZip({
      url: source,
      signal: option.signal,
      onProgress: option.onProgress,
      onEntryReady: async (entry, bytes) => {
        const index = frameIndex.get(entry.name);
        if (index === undefined) return;

        const blob = new Blob([bytes], { type: meta.mime_type || 'image/png' });
        await decodeFrame(index, blob, data, option, emitFirstFrame);
      }
    });
  } catch (error) {
    disposeFrames(data);
    throw error;
  }

  // 中央目录顺序不一定等于播放顺序，确保第 0 帧至少被加载过。
  if (!data.frames[0]) {
    disposeFrames(data);
    throw new Error('Ugoira archive is missing the first frame.');
  }

  data.complete = true;
  return data;
}

export async function extractUgoiraFrameBlobs(
  meta: UgoiraMeta,
  zipBlob: Blob,
  signal?: AbortSignal
): Promise<{ blobs: Blob[]; delays: number[] }> {
  signal?.throwIfAborted();

  const buffer = await zipBlob.arrayBuffer();
  signal?.throwIfAborted();

  const zip = await JSZip.loadAsync(buffer);
  const files = meta.frames.map((frame) => zip.file(frame.file));

  if (!files.length || files.some((file) => !file)) {
    throw new Error('Ugoira archive is missing frames.');
  }

  const blobs: Blob[] = [];
  for (let index = 0; index < files.length; index++) {
    signal?.throwIfAborted();
    blobs.push(await files[index]!.async('blob'));
  }

  signal?.throwIfAborted();

  return {
    blobs,
    delays: meta.frames.map((frame) => Math.max(Number(frame.delay) || 0, 0))
  };
}

export async function createUgoiraFramesFromZipBlob(
  meta: UgoiraMeta,
  zipBlob: Blob,
  option: UgoiraLoadOption = {}
): Promise<UgoiraFrames> {
  const { blobs } = await extractUgoiraFrameBlobs(meta, zipBlob, option.signal);
  const data = createEmptyFrames(meta);
  let firstFrameEmitted = false;

  const emitFirstFrame = () => {
    if (firstFrameEmitted) return;

    firstFrameEmitted = true;
    option.onFirstFrame?.(data);
  };

  try {
    for (let index = 0; index < blobs.length; index++) {
      option.signal?.throwIfAborted();
      await decodeFrame(index, blobs[index], data, option, emitFirstFrame);
    }
  } catch (error) {
    disposeFrames(data);
    throw error;
  }

  if (!data.width || !data.height) {
    disposeFrames(data);
    throw new Error('Invalid ugoira frame size.');
  }

  data.complete = true;
  return data;
}

async function createFramesFromFullZip(
  meta: UgoiraMeta,
  source: string,
  option: UgoiraLoadOption
): Promise<UgoiraFrames> {
  const zipBlob = await fetchBlob(source, {
    cache: false,
    onProgress: option.onProgress,
    signal: option.signal,
    timeout: null
  });

  option.signal?.throwIfAborted();

  return createUgoiraFramesFromZipBlob(meta, zipBlob, option);
}

async function createFrames(
  meta: UgoiraMeta,
  source: string,
  option: UgoiraLoadOption
): Promise<UgoiraFrames> {
  let firstFrameEmitted = false;

  const trackOption: UgoiraLoadOption = {
    ...option,
    onFirstFrame(data) {
      firstFrameEmitted = true;
      option.onFirstFrame?.(data);
    }
  };

  try {
    return await createFramesFromStream(meta, source, trackOption);
  } catch (error) {
    option.signal?.throwIfAborted();

    if (error instanceof DOMException && error.name === 'AbortError') throw error;

    // 已经开始播放后不再用整包重新开始，避免画面被替换成另一份数据。
    if (firstFrameEmitted) throw error;

    logger.warn('Streaming ugoira failed, falling back to full zip.', error);

    if (!(error instanceof UnsupportedZipError)) {
      logger.info('Streaming error detail:', error);
    }

    return createFramesFromFullZip(meta, source, trackOption);
  }
}

export function getCachedUgoiraFrames(id: string, source: string): UgoiraFrames | undefined {
  return frameCache.get(`${id}|${source}`);
}

export async function loadUgoiraFrames(
  id: string,
  meta: UgoiraMeta,
  option: UgoiraLoadOption = {}
): Promise<UgoiraFrames> {
  const source = option.source ?? meta.src;
  const cacheKey = `${id}|${source}`;

  const cached = frameCache.get(cacheKey);
  if (cached) {
    option.onProgress?.(100);
    option.onFirstFrame?.(cached);
    return cached;
  }

  let pending = pendingRequest.get(cacheKey);
  if (!pending) {
    pending = createFrames(meta, source, option)
      .then((data) => {
        cacheFrames(cacheKey, data);
        option.onProgress?.(100);
        return data;
      })
      .finally(() => pendingRequest.delete(cacheKey));

    pendingRequest.set(cacheKey, pending);
  }

  return pending;
}

export class UgoiraPlayer {
  private timer: number | null = null;
  private index = 0;
  private readonly context: CanvasRenderingContext2D;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly data: UgoiraFrames
  ) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Failed to create canvas context.');

    this.context = context;
    this.applySize();
  }

  get width() {
    return this.data.width;
  }

  get height() {
    return this.data.height;
  }

  start() {
    this.stop();
    this.index = 0;
    this.draw();
    this.schedule();
  }

  stop() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private applySize() {
    const { width, height } = this.data;
    if (!width || !height) return;

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  private schedule() {
    const frame = this.getFrame();
    const delay = frame
      ? Math.max(this.data.delays[this.index] ?? 0, 16)
      : 50;

    this.timer = window.setTimeout(() => {
      this.index = (this.index + 1) % this.data.frames.length;
      this.draw();
      this.schedule();
    }, delay);
  }

  private getFrame(): ImageBitmap | undefined {
    const { frames } = this.data;
    if (!frames.length) return;

    const current = frames[this.index];
    if (current) return current;

    for (let i = this.index - 1; i >= 0; i--) {
      if (frames[i]) return frames[i];
    }

    for (let i = this.index + 1; i < frames.length; i++) {
      if (frames[i]) return frames[i];
    }

    return undefined;
  }

  private draw() {
    const frame = this.getFrame();
    if (!frame) return;

    this.applySize();

    const { width, height } = this.data;
    this.context.clearRect(0, 0, width, height);
    this.context.drawImage(frame, 0, 0, width, height);
  }
}

export function clearUgoiraCache(id?: string) {
  if (id) {
    const prefix = `${id}|`;

    for (const [key, data] of frameCache) {
      if (key === id || key.startsWith(prefix)) {
        frameCache.delete(key);
        cachedFrameCount -= data.frames.length;
        disposeFrames(data);
      }
    }

    for (const key of pendingRequest.keys()) {
      if (key === id || key.startsWith(prefix)) pendingRequest.delete(key);
    }

    return;
  }

  frameCache.forEach(disposeFrames);
  frameCache.clear();
  pendingRequest.clear();
  cachedFrameCount = 0;
}

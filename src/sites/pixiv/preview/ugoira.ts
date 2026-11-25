import JSZip from 'jszip';
import { fetchBlob } from '@/lib/downloader/resourceCache';
import type { UgoiraMeta } from '../types';

export interface UgoiraFrames {
  frames: HTMLImageElement[];
  delays: number[];
  width: number;
  height: number;
  urls: string[];
  blobs: Blob[];
}

const CACHE_SIZE = 3;
const frameCache = new Map<string, UgoiraFrames>();
const pendingRequest = new Map<string, Promise<UgoiraFrames>>();

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode ugoira frame.'));
    img.src = url;
  });
}

function cacheFrames(id: string, data: UgoiraFrames) {
  frameCache.set(id, data);

  while (frameCache.size > CACHE_SIZE) {
    const [oldestId, oldest] = frameCache.entries().next().value!;
    frameCache.delete(oldestId);
    oldest.urls.forEach((url) => URL.revokeObjectURL(url));
    oldest.frames.forEach((frame) => (frame.src = ''));
  }
}

async function createFrames(
  meta: UgoiraMeta,
  onProgress?: (progress: number) => void
): Promise<UgoiraFrames> {
  const zipBlob = await fetchBlob(meta.originalSrc || meta.src, { cache: false, onProgress });
  const buffer = await zipBlob.arrayBuffer();

  const zip = await JSZip.loadAsync(buffer);
  const files = meta.frames.map((frame) => zip.file(frame.file));

  if (!files.length || files.some((file) => !file)) {
    throw new Error('Ugoira archive is missing frames.');
  }

  const urls: string[] = [];
  const frames: HTMLImageElement[] = [];
  const blobs: Blob[] = [];

  try {
    for (const file of files) {
      const blob = await file!.async('blob');
      blobs.push(blob);
      const url = URL.createObjectURL(blob);
      urls.push(url);
      frames.push(await loadImage(url));
    }
  } catch (error) {
    urls.forEach((url) => URL.revokeObjectURL(url));
    throw error;
  }

  const width = frames[0].naturalWidth;
  const height = frames[0].naturalHeight;

  if (!width || !height) {
    urls.forEach((url) => URL.revokeObjectURL(url));
    throw new Error('Invalid ugoira frame size.');
  }

  return {
    frames,
    delays: meta.frames.map((frame) => Math.max(Number(frame.delay) || 0, 0)),
    width,
    height,
    urls,
    blobs
  };
}

export async function loadUgoiraFrames(
  id: string,
  meta: UgoiraMeta,
  onProgress?: (progress: number) => void
): Promise<UgoiraFrames> {
  const cached = frameCache.get(id);
  if (cached) {
    onProgress?.(100);
    return cached;
  }

  let pending = pendingRequest.get(id);
  if (!pending) {
    pending = createFrames(meta, onProgress)
      .then((data) => {
        cacheFrames(id, data);
        return data;
      })
      .finally(() => pendingRequest.delete(id));

    pendingRequest.set(id, pending);
  }

  return pending;
}

export class UgoiraPlayer {
  private timer: number | null = null;
  private index = 0;
  private readonly context: CanvasRenderingContext2D;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly data: UgoiraFrames
  ) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Failed to create canvas context.');

    this.context = context;
    canvas.width = data.width;
    canvas.height = data.height;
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

  private schedule() {
    const delay = this.data.delays[this.index] ?? 0;
    this.timer = window.setTimeout(() => {
      this.index = (this.index + 1) % this.data.frames.length;
      this.draw();
      this.schedule();
    }, delay);
  }

  private draw() {
    const { frames, width, height } = this.data;
    this.context.clearRect(0, 0, width, height);
    this.context.drawImage(frames[this.index], 0, 0, width, height);
  }
}

export function clearUgoiraCache(id?: string) {
  if (id) {
    const data = frameCache.get(id);
    if (data) {
      frameCache.delete(id);
      data.urls.forEach((url) => URL.revokeObjectURL(url));
      data.frames.forEach((frame) => (frame.src = ''));
    }
    pendingRequest.delete(id);
    return;
  }

  frameCache.forEach((data) => {
    data.urls.forEach((url) => URL.revokeObjectURL(url));
    data.frames.forEach((frame) => (frame.src = ''));
  });
  frameCache.clear();
  pendingRequest.clear();
}

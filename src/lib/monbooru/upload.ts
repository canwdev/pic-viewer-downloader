import type { DownloadConfig } from '@/lib/downloader';
import { fetchBlob } from '@/lib/downloader/resourceCache';
import { logger } from '@/lib/logger';
import { uploadMonbooruImage } from './client';
import {
  monloaderSetting,
  normalizeMonbooruBaseUrl
} from '@/lib/store/monloaderSetting';

export const MONBOORU_VIA = 'pic-viewer-downloader';

export type MonbooruUploadMeta = {
  postId: string;
  url: string;
  tags: string[];
  folder: string;
  commentary?: string;
  source: string;
  via?: string;
};

function filenameOf(config: DownloadConfig, fallback: string): string {
  const name = config.path.split(/[/\\]/).pop()?.trim();
  return name || fallback;
}

export async function uploadConfigsToMonbooru(
  meta: MonbooruUploadMeta,
  configs: DownloadConfig | DownloadConfig[],
  signal?: AbortSignal,
  onProgress?: (progress: number) => void
): Promise<void> {
  if (!monloaderSetting.monbooruEnabled) {
    throw new Error('请先在设置中启用 Monbooru 直传，或启用 Monloader 连接');
  }
  const baseUrl = normalizeMonbooruBaseUrl(monloaderSetting.monbooruBaseUrl);
  if (!baseUrl) {
    throw new Error('请先在设置中填写 Monbooru 地址，或将保存至改为本地');
  }
  if (!monloaderSetting.monbooruToken.trim()) {
    throw new Error('请先在设置中填写 Monbooru API 令牌，或将保存至改为本地');
  }

  const list = Array.isArray(configs) ? configs : [configs];
  if (!list.length) return;

  for (let i = 0; i < list.length; i++) {
    signal?.throwIfAborted();
    const config = list[i];
    const sourceBlob = await fetchBlob(config.src, {
      signal,
      headers: config.headers,
      onProgress: (progress) => {
        onProgress?.(((i + progress / 100) / list.length) * 100);
      }
    });

    signal?.throwIfAborted();

    let blob = sourceBlob;
    if (typeof config.beforeFileSave === 'function') {
      const modified = await config.beforeFileSave(sourceBlob, config, signal);
      signal?.throwIfAborted();
      if (!modified) continue;
      blob = modified;
    }

    const filename = filenameOf(config, `${meta.postId}_${i}`);
    const result = await uploadMonbooruImage(
      {
        baseUrl,
        token: monloaderSetting.monbooruToken
      },
      {
        blob,
        filename,
        gallery: monloaderSetting.monbooruGallery,
        folder: meta.folder,
        tags: meta.tags,
        source: meta.source,
        postId: meta.postId,
        url: meta.url,
        via: meta.via ?? MONBOORU_VIA,
        commentary: meta.commentary
      },
      signal
    );

    if (result.duplicate) {
      logger.info('Monbooru duplicate merged:', meta.url, result.imageId);
    } else {
      logger.info('Monbooru image uploaded:', meta.url, result.imageId);
    }

    onProgress?.(((i + 1) / list.length) * 100);
  }
}

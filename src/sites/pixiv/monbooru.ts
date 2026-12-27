import type { DownloadConfig } from '@/lib/downloader';
import { fetchBlob } from '@/lib/downloader/resourceCache';
import { logger } from '@/lib/logger';
import { uploadMonbooruImage } from '@/lib/monbooru/client';
import {
  monloaderSetting,
  normalizeMonbooruBaseUrl
} from '@/lib/store/monloaderSetting';
import type { PixivMeta } from './parser';
import { renderPixivFolderTemplate } from './monloader';

const MONBOORU_VIA = 'pic-viewer-downloader';

function buildTags(meta: PixivMeta): string[] {
  const tags = [...meta.tags];
  const isExplicit = tags.some((tag) => /^r-18g?$/i.test(tag.trim()));
  if (isExplicit && !tags.includes('rating:explicit')) {
    tags.push('rating:explicit');
  }
  return tags;
}

function filenameOf(config: DownloadConfig, fallback: string): string {
  const name = config.path.split(/[/\\]/).pop()?.trim();
  return name || fallback;
}

export async function uploadPixivConfigsToMonbooru(
  meta: PixivMeta,
  configs: DownloadConfig | DownloadConfig[],
  signal?: AbortSignal,
  onProgress?: (progress: number) => void
): Promise<void> {
  const baseUrl = normalizeMonbooruBaseUrl(monloaderSetting.monbooruBaseUrl);
  if (!baseUrl) {
    throw new Error('当前操作需要 Monbooru 直传，请先在设置中填写 Monbooru 地址，或将保存至改为本地');
  }
  if (!monloaderSetting.monbooruToken.trim()) {
    throw new Error('当前操作需要 Monbooru 直传，请先在设置中填写 Monbooru API 令牌，或将保存至改为本地');
  }

  const list = Array.isArray(configs) ? configs : [configs];
  if (!list.length) return;

  const folder = renderPixivFolderTemplate(monloaderSetting.monbooruFolderTemplate, meta);
  const tags = buildTags(meta);
  const artworkUrl = `https://www.pixiv.net/artworks/${meta.id}`;

  for (let i = 0; i < list.length; i++) {
    signal?.throwIfAborted();
    const config = list[i];
    const sourceBlob = await fetchBlob(config.src, {
      signal,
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

    const filename = filenameOf(config, `${meta.id}_${i}`);
    const result = await uploadMonbooruImage(
      {
        baseUrl,
        token: monloaderSetting.monbooruToken
      },
      {
        blob,
        filename,
        gallery: monloaderSetting.monbooruGallery,
        folder,
        tags,
        source: 'pixiv',
        postId: meta.id,
        url: artworkUrl,
        via: MONBOORU_VIA,
        commentary: meta.comment
      },
      signal
    );

    if (result.duplicate) {
      logger.info('Monbooru duplicate merged:', artworkUrl, result.imageId);
    } else {
      logger.info('Monbooru image uploaded:', artworkUrl, result.imageId);
    }

    onProgress?.(((i + 1) / list.length) * 100);
  }
}

import type { DownloadConfig } from '@/lib/downloader';
import { uploadConfigsToMonbooru } from '@/lib/monbooru/upload';
import {
  monloaderSetting,
  normalizeMonbooruBaseUrl
} from '@/lib/store/monloaderSetting';
import type { PixivMeta } from './parser';
import { renderPixivFolderTemplate } from './monloader';

export function isMonbooruDirectEnabledAndConfigured(): boolean {
  return (
    monloaderSetting.monbooruEnabled &&
    !!normalizeMonbooruBaseUrl(monloaderSetting.monbooruBaseUrl) &&
    !!monloaderSetting.monbooruToken.trim()
  );
}

function buildTags(meta: PixivMeta): string[] {
  const tags = [...meta.tags];
  const isExplicit = tags.some((tag) => /^r-18g?$/i.test(tag.trim()));
  if (isExplicit && !tags.includes('rating:explicit')) {
    tags.push('rating:explicit');
  }
  return tags;
}

export async function uploadPixivConfigsToMonbooru(
  meta: PixivMeta,
  configs: DownloadConfig | DownloadConfig[],
  signal?: AbortSignal,
  onProgress?: (progress: number) => void
): Promise<void> {
  const folder = renderPixivFolderTemplate(monloaderSetting.monbooruFolderTemplate, meta);

  return uploadConfigsToMonbooru(
    {
      postId: meta.id,
      url: `https://www.pixiv.net/artworks/${meta.id}`,
      tags: buildTags(meta),
      folder,
      commentary: meta.comment,
      source: 'pixiv'
    },
    configs,
    signal,
    onProgress
  );
}

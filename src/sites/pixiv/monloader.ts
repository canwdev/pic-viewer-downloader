import type { PixivMeta } from './parser';
import { enqueueUrl } from '@/lib/monloader/client';
import {
  monloaderSetting,
  normalizeMonloaderBaseUrl
} from '@/lib/store/monloaderSetting';
import { renderFolderTemplate } from '@/sites/base/folderTemplate';

const MONLOADER_VIA = 'pic-viewer-downloader';

export function renderPixivFolderTemplate(template: string, meta: PixivMeta): string {
  return renderFolderTemplate(template, {
    id: meta.id,
    platform: 'pixiv',
    artist: meta.artist,
    artistID: meta.userId,
    title: meta.title,
    tags: meta.tags,
    date: meta.createDate
  });
}

export async function enqueuePixivArtwork(
  meta: PixivMeta,
  signal?: AbortSignal,
  options: { maxItems?: number } = {}
) {
  const baseUrl = normalizeMonloaderBaseUrl(monloaderSetting.baseUrl);
  if (!baseUrl) {
    throw new Error('请先在设置中填写 monloader 服务地址');
  }
  if (!monloaderSetting.token.trim()) {
    throw new Error('请先在设置中填写 monloader API 令牌');
  }

  const url = `https://www.pixiv.net/artworks/${meta.id}`;
  const folder = renderPixivFolderTemplate(monloaderSetting.monloaderFolderTemplate, meta);

  return enqueueUrl(
    {
      baseUrl,
      token: monloaderSetting.token
    },
    url,
    {
      gallery: monloaderSetting.monloaderGallery,
      folder,
      via: MONLOADER_VIA,
      maxItems: options.maxItems
    },
    signal
  );
}

export function isMonloaderEnabledAndConfigured(): boolean {
  return (
    monloaderSetting.monloaderEnabled &&
    !!normalizeMonloaderBaseUrl(monloaderSetting.baseUrl) &&
    !!monloaderSetting.token.trim()
  );
}

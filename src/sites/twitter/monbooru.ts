import type { DownloadConfig } from '@/lib/downloader';
import { MONBOORU_VIA, uploadConfigsToMonbooru } from '@/lib/monbooru/upload';
import { monloaderSetting } from '@/lib/store/monloaderSetting';
import { renderFolderTemplate } from '@/sites/base/folderTemplate';
import type { TwitterTweetMeta } from './capture';

export async function uploadTwitterConfigsToMonbooru(
  meta: TwitterTweetMeta,
  configs: DownloadConfig | DownloadConfig[],
  signal?: AbortSignal,
  onProgress?: (progress: number) => void
): Promise<void> {
  const folder = renderFolderTemplate(monloaderSetting.monbooruFolderTemplate, {
    id: meta.id,
    platform: 'twitter',
    artist: meta.artist,
    artistID: meta.userId,
    title: meta.title,
    tags: meta.tags,
    date: meta.createDate
  });

  return uploadConfigsToMonbooru(
    {
      postId: meta.id,
      url: meta.tweetUrl,
      tags: meta.tags,
      folder,
      commentary: meta.text,
      source: 'twitter',
      via: MONBOORU_VIA
    },
    configs,
    signal,
    onProgress
  );
}

import { ConvertFormat } from '../converter/adapter';
import { legacyConfig } from './legacyConfig';
import { createPersistedStore } from './storage.svelte';

export const enum PixivTagLocale {
  JAPANESE = 'ja',
  CHINESE = 'zh',
  TRADITIONAL_CHINESE = 'zh_tw',
  ENGLISH = 'en'
}

export type UgoiraFormat = ConvertFormat | 'zip';

export type PixivDownloadQuality = 'original' | 'regular' | 'small' | 'thumb';

type SiteFeatureState = {
  ugoiraFormat: UgoiraFormat | null;
  downloadQuality: PixivDownloadQuality;
  mixSeasonalEffect: boolean | null;
  tagLocale: PixivTagLocale | null;
  compressMultiIllusts: boolean | null;
  compressManga: boolean | null;
  addBookmark: boolean | null;
  bookmarkWithTags: boolean | null;
  privateBookmarkIfR18: boolean | null;
  likeIllustWhenDownloading: boolean | null;
};

export const siteFeature = createPersistedStore<SiteFeatureState>('pdl-site-state', {
  ugoiraFormat: null,
  downloadQuality: 'original',
  mixSeasonalEffect: null,
  tagLocale: null,
  compressMultiIllusts: null,
  compressManga: null,
  addBookmark: legacyConfig.addBookmark ?? null,
  bookmarkWithTags: null,
  privateBookmarkIfR18: null,
  likeIllustWhenDownloading: null
});

import { createPersistedStore } from './storage';

export const enum PixivTagLocale {
  JAPANESE = 'ja',
  CHINESE = 'zh',
  TRADITIONAL_CHINESE = 'zh_tw',
  ENGLISH = 'en'
}

export type PixivDownloadQuality = 'original' | 'regular' | 'small' | 'thumb';

type SiteFeatureState = {
  downloadQuality: PixivDownloadQuality;
  tagLocale: PixivTagLocale | null;
};

export const siteFeature = createPersistedStore<SiteFeatureState>('pvd-site-state', {
  downloadQuality: 'original',
  tagLocale: null
});

import { createPersistedStore } from './storage';

export const enum PixivTagLocale {
  JAPANESE = 'ja',
  CHINESE = 'zh',
  TRADITIONAL_CHINESE = 'zh_tw',
  ENGLISH = 'en'
}

type SiteFeatureState = {
  tagLocale: PixivTagLocale | null;
};


export const siteFeature = createPersistedStore<SiteFeatureState>('pvd-site-state', {
  tagLocale: null
});

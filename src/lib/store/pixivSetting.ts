import { createPersistedStore } from './storage';

export type PixivDownloadQuality = 'original' | 'regular' | 'small' | 'thumb';

type PixivSettingState = {
  downloadQuality: PixivDownloadQuality;
};

export const pixivSetting = createPersistedStore<PixivSettingState>('pvd-pixiv-setting', {
  downloadQuality: 'regular'
});

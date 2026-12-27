import { createPersistedStore } from './storage';

type TwitterSettingState = {
  /** 是否在扫描推文时自动展开敏感内容 */
  autoExpandSensitive: boolean;
  /** 下载时是否自动点击推文点赞按钮 */
  likeOnDownload: boolean;
};

export const twitterSetting = createPersistedStore<TwitterSettingState>('pvd-twitter-setting', {
  autoExpandSensitive: false,
  likeOnDownload: false
});

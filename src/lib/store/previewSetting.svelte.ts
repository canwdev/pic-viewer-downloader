import { createPersistedStore } from './storage.svelte';

type PreviewSettingState = {
  /** 是否启用鼠标悬停预览 */
  enablePreview: boolean;
  /** 是否预览动图（ugoira） */
  enableAnimePreview: boolean;
  /** 延迟显示预览图，单位毫秒 */
  previewDelay: number;
  /** 使用 Ctrl 键控制预览图显示 */
  previewByKey: boolean;
  /** 全屏预览 */
  previewFullScreen: boolean;
  /** 预览时阻止页面滚动 */
  scrollLockWhenPreview: boolean;
  /** 预览时显示原图 */
  previewOriginal: boolean;
};

export const previewSetting = createPersistedStore<PreviewSettingState>('pdl-preview-setting', {
  enablePreview: true,
  enableAnimePreview: true,
  previewDelay: 200,
  previewByKey: false,
  previewFullScreen: false,
  scrollLockWhenPreview: true,
  previewOriginal: false
});

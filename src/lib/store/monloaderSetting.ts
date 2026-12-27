import { reactive, watch } from 'vue';
import { GM_getValue, GM_setValue } from '$';

export type MonloaderSettingState = {
  monbooruEnabled: boolean;
  monloaderEnabled: boolean;
  baseUrl: string;
  token: string;
  monloaderGallery: string;
  monloaderFolderTemplate: string;
  monbooruBaseUrl: string;
  monbooruToken: string;
  monbooruGallery: string;
  monbooruFolderTemplate: string;
};

const STORAGE_KEY = 'pvd-monloader-setting';

const defaultState: MonloaderSettingState = {
  monbooruEnabled: true,
  monloaderEnabled: false,
  baseUrl: 'http://127.0.0.1:8456',
  token: '',
  monloaderGallery: '',
  monloaderFolderTemplate: 'pixiv/{artist}',
  monbooruBaseUrl: 'http://127.0.0.1:8455',
  monbooruToken: '',
  monbooruGallery: '',
  monbooruFolderTemplate: 'pixiv/{artist}'
};

let gmAvailable = false;
try {
  if (typeof GM_getValue === 'function') {
    const stored = GM_getValue<Partial<MonloaderSettingState> | null>(STORAGE_KEY, null);
    gmAvailable = true;
    if (stored && typeof stored === 'object') {
      Object.assign(defaultState, stored);
    }
  }
} catch {
  gmAvailable = false;
}

if (!gmAvailable) {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const stored = JSON.parse(raw) as Partial<MonloaderSettingState>;
      if (stored && typeof stored === 'object') {
        Object.assign(defaultState, stored);
      }
    }
  } catch {
    // 忽略损坏的本地设置
  }
}

export const monloaderSetting = reactive<MonloaderSettingState>({ ...defaultState });

watch(
  monloaderSetting,
  () => {
    const snapshot: MonloaderSettingState = {
      monbooruEnabled: monloaderSetting.monbooruEnabled,
      monloaderEnabled: monloaderSetting.monloaderEnabled,
      baseUrl: monloaderSetting.baseUrl,
      token: monloaderSetting.token,
      monloaderGallery: monloaderSetting.monloaderGallery,
      monloaderFolderTemplate: monloaderSetting.monloaderFolderTemplate,
      monbooruBaseUrl: monloaderSetting.monbooruBaseUrl,
      monbooruToken: monloaderSetting.monbooruToken,
      monbooruGallery: monloaderSetting.monbooruGallery,
      monbooruFolderTemplate: monloaderSetting.monbooruFolderTemplate
    };

    try {
      if (gmAvailable && typeof GM_setValue === 'function') {
        GM_setValue(STORAGE_KEY, snapshot);
      } else {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      }
    } catch {
      // 存储不可用时仅保留内存状态
    }
  },
  { deep: true, flush: 'sync' }
);

export function normalizeMonloaderBaseUrl(input: string): string {
  let value = input.trim();
  if (!value) return '';

  if (!/^https?:\/\//i.test(value)) {
    value = 'http://' + value;
  }

  return value.replace(/\/+$/, '');
}

export function normalizeMonbooruBaseUrl(input: string): string {
  return normalizeMonloaderBaseUrl(input);
}

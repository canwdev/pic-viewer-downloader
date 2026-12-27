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
export const DEFAULT_FOLDER_TEMPLATE = '{platform}/{artist}';
const LEGACY_FIXED_FOLDER_TEMPLATES = new Set(['pixiv/{artist}', 'twitter/{artist}']);

const initialDefaultState: MonloaderSettingState = {
  monbooruEnabled: true,
  monloaderEnabled: false,
  baseUrl: 'http://127.0.0.1:8456',
  token: '',
  monloaderGallery: '',
  monloaderFolderTemplate: DEFAULT_FOLDER_TEMPLATE,
  monbooruBaseUrl: 'http://127.0.0.1:8455',
  monbooruToken: '',
  monbooruGallery: '',
  monbooruFolderTemplate: DEFAULT_FOLDER_TEMPLATE
};

const defaultState: MonloaderSettingState = { ...initialDefaultState };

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
    const snapshot: Partial<MonloaderSettingState> = {};
    for (const field of Object.keys(initialDefaultState) as Array<keyof MonloaderSettingState>) {
      const value = monloaderSetting[field];
      if (JSON.stringify(value) !== JSON.stringify(initialDefaultState[field])) {
        (snapshot as Record<string, unknown>)[field] = value;
      }
    }

    try {
      if (gmAvailable && typeof GM_setValue === 'function') {
        GM_setValue(STORAGE_KEY, snapshot);
      } else if (Object.keys(snapshot).length) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // 存储不可用时仅保留内存状态
    }
  },
  { deep: true, flush: 'sync' }
);

// 旧版固定站点名默认模板统一为 {platform}，用户自定义模板保持不变。
if (LEGACY_FIXED_FOLDER_TEMPLATES.has(monloaderSetting.monloaderFolderTemplate)) {
  monloaderSetting.monloaderFolderTemplate = DEFAULT_FOLDER_TEMPLATE;
}
if (LEGACY_FIXED_FOLDER_TEMPLATES.has(monloaderSetting.monbooruFolderTemplate)) {
  monloaderSetting.monbooruFolderTemplate = DEFAULT_FOLDER_TEMPLATE;
}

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

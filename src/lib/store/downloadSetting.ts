import { FilenameConflictAction } from '../downloader/fileSaveAdapters/fileSystemAccess';
import { env } from '../env';
import { replaceInvalidChar } from '../util';
import { createPersistedStore } from './storage';

export type SaveDestination = 'local' | 'monbooru';

export type DownloadSettingState = {
  saveDestination: SaveDestination;
  directoryTemplate: string;
  filenameTemplate: string;
  useFileSystemAccessApi: boolean;
  filenameConflictAction: FilenameConflictAction;
};

type DownloadSettingProto = ThisType<DownloadSettingState> & {
  readonly isSubpathSupported: boolean;
  setDirectoryTemplate(template: string): string;
  setFilenameTemplate(template: string): string;
};

export const DEFAULT_DIRECTORY_TEMPLATE = '{platform}/{artist}';
const LEGACY_FIXED_DIRECTORY_TEMPLATES = new Set(['pixiv/{artist}', 'twitter/{artist}']);

export const downloadSetting = createPersistedStore<DownloadSettingState, DownloadSettingProto>(
  'pvd-download-setting',
  {
    saveDestination: 'local',
    directoryTemplate: DEFAULT_DIRECTORY_TEMPLATE,
    filenameTemplate: '{id}',
    useFileSystemAccessApi: false,
    filenameConflictAction: FilenameConflictAction.SKIP
  },
  {
    get isSubpathSupported() {
      return this.useFileSystemAccessApi || env.isSupportSubpath();
    },

    setDirectoryTemplate(template: string): string {
      const newTemplate = template.split('/').map(replaceInvalidChar).filter(Boolean).join('/');

      if (newTemplate !== this.directoryTemplate) {
        this.directoryTemplate = newTemplate;
      }

      return newTemplate;
    },

    setFilenameTemplate(template: string): string {
      const newTemplate = replaceInvalidChar(template);

      if (newTemplate === '') return this.filenameTemplate;

      if (newTemplate !== this.filenameTemplate) {
        this.filenameTemplate = newTemplate;
      }

      return newTemplate;
    }
  }
);

// 旧版固定站点名默认模板统一为 {platform}，用户自定义模板保持不变。
if (LEGACY_FIXED_DIRECTORY_TEMPLATES.has(downloadSetting.directoryTemplate)) {
  downloadSetting.directoryTemplate = DEFAULT_DIRECTORY_TEMPLATE;
}

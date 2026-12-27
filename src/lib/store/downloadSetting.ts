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

export const downloadSetting = createPersistedStore<DownloadSettingState, DownloadSettingProto>(
  'pvd-download-setting',
  {
    saveDestination: 'local',
    directoryTemplate: '',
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

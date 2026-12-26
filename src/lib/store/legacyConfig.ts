import type { FilenameConflictAction } from '../downloader/fileSaveAdapters/fileSystemAccess';

interface ConfigData {
  folderPattern: string;
  filenamePattern: string;
  tagLang: string;
  useFileSystemAccess: boolean;
  fileSystemFilenameConflictAction: FilenameConflictAction;
  historyBackupInterval: number;
  lastHistoryBackup: number;
}

const configStr = window.localStorage.getItem('pdlSetting');

if (configStr) window.localStorage.removeItem('pdlSetting');

export const legacyConfig: Partial<ConfigData> = configStr ? JSON.parse(configStr) : {};

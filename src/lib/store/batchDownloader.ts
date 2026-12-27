import { createPersistedStore } from './storage';

export type BatchDownloaderState = {
  selectedFilters: string[] | null;
  blacklistTag: string[];
  whitelistTag: string[];
  downloadAllPages: boolean;
  pageStart: number;
  pageEnd: number;
  retryFailed: boolean;
};

export const batchDownloaderStore = createPersistedStore<BatchDownloaderState>(
  'pvd-batch-downloader',
  {
    selectedFilters: null,
    blacklistTag: [],
    whitelistTag: [],
    downloadAllPages: true,
    pageStart: 1,
    pageEnd: 1,
    retryFailed: false
  }
);

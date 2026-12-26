import type { MediaMeta } from '@/sites/base/parser';
import type {
  BatchDownloadConfig,
  BatchDownloadDefinition,
  PageOption
} from './Downloader/useBatchDownload';
import type { TemplateData } from '@/sites/base/downloadConfig';

export type PdlAppState = {
  supportedTemplate: Partial<TemplateData>;
  downloaderConfig?: BatchDownloadConfig<MediaMeta<string | string[]>, PageOption<MediaMeta<string | string[]>>>;
  useBatchDownload?: BatchDownloadDefinition<MediaMeta<string | string[]>, PageOption<MediaMeta<string | string[]>>>;
  settingsOpen: boolean;
};

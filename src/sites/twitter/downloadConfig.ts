import type { DownloadConfig } from '@/lib/downloader';
import {
  MediaDownloadConfig,
  SupportedTemplate,
  type OptionBase,
  type TemplateData
} from '@/sites/base/downloadConfig';
import type { TwitterTweetMeta } from './capture';

export class TwitterDownloadConfig extends MediaDownloadConfig<string[]> {
  protected userId: string;

  constructor(mediaMeta: TwitterTweetMeta) {
    super(mediaMeta);
    this.userId = mediaMeta.userId;
  }

  static get supportedTemplate() {
    return {
      [SupportedTemplate.ID]: '{id}',
      [SupportedTemplate.PLATFORM]: '{platform}',
      [SupportedTemplate.ARTIST]: '{artist}',
      [SupportedTemplate.ARTISTID]: '{artistID}',
      [SupportedTemplate.DATE]: '{date} {date(YYYY-MM-DD)}',
      [SupportedTemplate.PAGE]: '{page}',
      [SupportedTemplate.TAGS]: '{tags}',
      [SupportedTemplate.TITLE]: '{title}'
    };
  }

  protected getHeaders() {
    return {
      referer: 'https://x.com/'
    };
  }

  protected getTemplateData(data: Partial<TemplateData> = {}): Partial<TemplateData> {
    return {
      id: this.id,
      platform: 'twitter',
      artist: this.normalizeString(this.artist) || 'twitter',
      artistID: this.userId,
      date: this.createDate,
      title: this.normalizeString(this.title) || this.id,
      tags: this.tags.join('_'),
      ...data
    };
  }

  private buildConfig(option: OptionBase, index: number): DownloadConfig {
    const {
      filenameTemplate,
      directoryTemplate,
      setProgress,
      useFileSystemAccessApi,
      filenameConflictAction
    } = option;

    return {
      headers: this.getHeaders(),
      taskId: this.getTaskId(),
      src: this.getSrc(index),
      path: this.getSavePath(
        directoryTemplate,
        filenameTemplate,
        this.getExt(index),
        this.getTemplateData({ page: String(index) })
      ),
      timeout: this.getDownloadTimeout(index),
      onProgress: setProgress,
      useFileSystemAccessApi,
      filenameConflictAction
    };
  }

  create(option: OptionBase): DownloadConfig {
    return this.buildConfig(option, 0);
  }

  createAt(option: OptionBase, index: number): DownloadConfig {
    if (index < 0 || index >= this.src.length) {
      throw new RangeError(`Media index out of range: ${index}`);
    }
    return this.buildConfig(option, index);
  }

  createMulti(option: OptionBase): DownloadConfig[] {
    return this.src.map((_, index) => this.buildConfig(option, index));
  }
}

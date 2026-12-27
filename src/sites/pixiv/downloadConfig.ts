import type { PixivMeta } from './parser';
import type { DownloadConfig } from '@/lib/downloader';
import {
  MediaDownloadConfig,
  SupportedTemplate,
  type OptionBase,
  type TemplateData
} from '@/sites/base/downloadConfig';
import type { UgoiraMeta } from './types';
import { extractUgoiraFrameBlobs, getCachedUgoiraFrames } from './preview/ugoira';
import { mp4 } from '@/lib/converter/mp4';

interface PixivOptionBase extends OptionBase {
  useTranslatedTags: boolean;
}

interface PixivIndexOption extends PixivOptionBase {
  index: number;
}

export class PixivDownloadConfig extends MediaDownloadConfig<string | string[]> {
  protected ugoiraMeta: UgoiraMeta | undefined;
  protected userId: string;
  protected comment: string;
  protected translatedTags: string[];
  protected bookmarkCount: number;

  constructor(mediaMeta: PixivMeta) {
    super(mediaMeta);

    this.ugoiraMeta = 'ugoiraMeta' in mediaMeta ? mediaMeta.ugoiraMeta : undefined;
    this.userId = mediaMeta.userId;
    this.comment = mediaMeta.comment;
    this.translatedTags = mediaMeta.tagsTranslated;
    this.bookmarkCount = mediaMeta.bookmarkCount;
  }

  static get supportedTemplate() {
    return {
      [SupportedTemplate.ID]: '{id}',
      [SupportedTemplate.PLATFORM]: '{platform}',
      [SupportedTemplate.ARTIST]: '{artist}',
      [SupportedTemplate.ARTISTID]: '{artistID}',
      [SupportedTemplate.DATE]: '{date} {date(YYYY-MM-DD)}',
      [SupportedTemplate.PAGE]: '{page}',
      [SupportedTemplate.SCORE]: '{score}: bookmarkCount',
      [SupportedTemplate.TAGS]: '{tags}',
      [SupportedTemplate.TITLE]: '{title}'
    };
  }

  getHeaders() {
    return {
      referer: 'https://www.pixiv.net'
    };
  }

  protected getTemplateData(
    data: Partial<typeof PixivDownloadConfig.supportedTemplate> & { page: string }
  ): typeof PixivDownloadConfig.supportedTemplate {
    return {
      id: this.id,
      platform: 'pixiv',
      artist: this.normalizeString(this.artist) || this.userId,
      artistID: this.userId,
      date: this.createDate,
      score: String(this.bookmarkCount),
      title: this.normalizeString(this.title) || this.id,
      tags: this.tags.join('_'),
      ...data
    };
  }

  create(option: PixivOptionBase | PixivIndexOption): DownloadConfig {
    const {
      filenameTemplate,
      directoryTemplate,
      setProgress,
      useTranslatedTags,
      useFileSystemAccessApi,
      filenameConflictAction
    } = option;
    const index = 'index' in option ? option.index : 0;
    const headers = this.getHeaders();

    const templateData = this.getTemplateData(
      useTranslatedTags
        ? {
            tags: this.translatedTags.join('_'),
            page: String(index)
          }
        : {
            page: String(index)
          }
    );

    return {
      headers,
      taskId: this.getTaskId(),
      src: this.getSrc(index),
      path: this.getSavePath(directoryTemplate, filenameTemplate, this.getExt(index), templateData),
      timeout: this.getDownloadTimeout(index),
      onProgress: setProgress,
      useFileSystemAccessApi,
      filenameConflictAction
    };
  }

  createMulti(option: PixivOptionBase): DownloadConfig[] {
    if (!this.isStringArray(this.src)) throw new Error(`Artwork ${this.id} only have one media.`);

    const {
      filenameTemplate,
      directoryTemplate,
      setProgress,
      useTranslatedTags,
      useFileSystemAccessApi,
      filenameConflictAction
    } = option;
    const taskId = this.getTaskId();
    const headers = this.getHeaders();

    const onFileSaved = setProgress ? this.getMultipleMediaDownloadCB(setProgress) : undefined;

    const overwriteData: Partial<TemplateData> = useTranslatedTags
      ? {
          tags: this.translatedTags.join('_')
        }
      : {};

    return this.src.map((src, i) => {
      return {
        headers,
        taskId,
        src,
        path: this.getSavePath(
          directoryTemplate,
          filenameTemplate,
          this.getExt(i),
          this.getTemplateData({
            ...overwriteData,
            page: String(i)
          })
        ),
        timeout: this.getDownloadTimeout(),
        onFileSaved,
        useFileSystemAccessApi,
        filenameConflictAction
      };
    });
  }

  /**
   * 直接下载 Pixiv 已经打包好的 ugoira ZIP。
   * 失败时回退为逐帧保存。
   */
  createUgoiraZip(option: PixivOptionBase): DownloadConfig {
    const {
      filenameTemplate,
      directoryTemplate,
      setProgress,
      useTranslatedTags,
      useFileSystemAccessApi,
      filenameConflictAction
    } = option;

    const ugoiraMeta = this.ugoiraMeta;
    if (!ugoiraMeta) throw new Error('No ugoira metadata available.');

    const overwriteData: Partial<TemplateData> = useTranslatedTags
      ? {
          tags: this.translatedTags.join('_')
        }
      : {};

    const path = this.getSavePath(
      directoryTemplate,
      filenameTemplate,
      'zip',
      this.getTemplateData({
        ...overwriteData,
        page: String(this.src.length)
      })
    );

    return {
      headers: this.getHeaders(),
      taskId: this.getTaskId(),
      src: ugoiraMeta.originalSrc || ugoiraMeta.src,
      path,
      timeout: this.videoTimeout,
      onProgress: setProgress,
      useFileSystemAccessApi,
      filenameConflictAction,
      fallback: () => this.createMulti(option)
    };
  }

  /**
   * 下载官方 ugoira ZIP，并使用与悬浮预览相同的解帧逻辑转换为 MP4。
   */
  createUgoiraMp4(option: PixivOptionBase): DownloadConfig {
    const {
      filenameTemplate,
      directoryTemplate,
      setProgress,
      useTranslatedTags,
      useFileSystemAccessApi,
      filenameConflictAction
    } = option;

    const ugoiraMeta = this.ugoiraMeta;
    if (!ugoiraMeta) throw new Error('No ugoira metadata available.');

    const taskId = this.getTaskId();
    const source = ugoiraMeta.originalSrc || ugoiraMeta.src;
    const templateData = this.getTemplateData(
      useTranslatedTags
        ? {
            tags: this.translatedTags.join('_'),
            page: String(0)
          }
        : {
            page: String(0)
          }
    );

    const path = this.getSavePath(directoryTemplate, filenameTemplate, 'mp4', templateData);

    return {
      headers: this.getHeaders(),
      taskId,
      src: source,
      path,
      timeout: this.videoTimeout,
      onProgress: setProgress,
      beforeFileSave: async (zipBlob, _config, signal) => {
        signal?.throwIfAborted();

        const cached = getCachedUgoiraFrames(this.id, source);
        const { blobs, delays } = cached?.complete
          ? { blobs: cached.blobs as Blob[], delays: cached.delays }
          : await extractUgoiraFrameBlobs(ugoiraMeta, zipBlob, signal);

        signal?.throwIfAborted();
        return await mp4(blobs, delays, undefined, signal);
      },
      useFileSystemAccessApi,
      filenameConflictAction,
      fallback: () => this.createUgoiraZip(option)
    };
  }

  /**
   * 只下载动图的第一帧，作为静态图片保存。
   */
  createFirstFrame(option: PixivOptionBase): DownloadConfig {
    const ugoiraMeta = this.ugoiraMeta;
    if (!ugoiraMeta) throw new Error('No ugoira metadata available.');

    const {
      filenameTemplate,
      directoryTemplate,
      setProgress,
      useTranslatedTags,
      useFileSystemAccessApi,
      filenameConflictAction
    } = option;

    const templateData = this.getTemplateData(
      useTranslatedTags
        ? {
            tags: this.translatedTags.join('_'),
            page: String(0)
          }
        : {
            page: String(0)
          }
    );

    return {
      headers: this.getHeaders(),
      taskId: this.getTaskId(),
      src: this.getSrc(0),
      path: this.getSavePath(directoryTemplate, filenameTemplate, this.getExt(0), templateData),
      timeout: this.getDownloadTimeout(0),
      onProgress: setProgress,
      useFileSystemAccessApi,
      filenameConflictAction
    };
  }
}

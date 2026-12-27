import type { DownloadConfig } from '@/lib/downloader';
import type { MediaMeta } from '@/sites/base/parser';
import { replaceInvalidChar, unescapeHtml } from '@/lib/util';
import dayjs from 'dayjs';
import { regexp } from '@/lib/regExp';
import type { DownloadSettingState } from '@/lib/store/downloadSetting';

export const enum SupportedTemplate {
  ID = 'id',
  PLATFORM = 'platform',
  ARTIST = 'artist',
  ARTISTID = 'artistID',
  DATE = 'date',
  SCORE = 'score',
  TAGS = 'tags',
  TITLE = 'title',
  PAGE = 'page'
}

export type TemplateData = {
  [k in SupportedTemplate]: string;
};

export interface OptionBase extends DownloadSettingState {
  setProgress?: (progress: number) => void;
  headers?: Record<string, string>;
}

export abstract class MediaDownloadConfig<T extends string | string[] = string> {
  protected id: string;
  protected src: T;
  protected ext: T;
  protected artist: string;
  protected title: string;
  protected tags: string[];
  protected createDate: string;

  protected imageTimeout: number | undefined = 60000;
  protected videoTimeout: number | undefined = undefined;

  protected taskId: string | undefined = undefined;

  protected downloaded: number;
  protected total: number;

  protected onDownloadCompleted: (() => void) | undefined = undefined;

  protected constructor(mediaMeta: MediaMeta<T>) {
    const { id, src, extendName, artist, title, tags, createDate } = mediaMeta;

    this.id = id;
    this.src = src;
    this.ext = extendName;
    this.artist = artist;
    this.title = title;
    this.tags = tags;
    this.createDate = createDate;

    this.total = Array.isArray(src) ? src.length : 1;
    this.downloaded = 0;
  }

  static get supportedTemplate(): Partial<TemplateData> {
    throw new Error('Should be overwritten by a subclass');
  }

  protected normalizeString(str: string): string {
    return replaceInvalidChar(unescapeHtml(str));
  }

  protected isStringArray(val: string | string[]): val is string[] {
    return Array.isArray(val);
  }

  protected isImageExt(ext: string) {
    return regexp.imageExt.test(ext);
  }

  protected getTaskId(): string {
    return (this.taskId ??= this.id + '_' + Math.random().toString(36).slice(2));
  }

  protected getSrc(idx = 0): string {
    return Array.isArray(this.src) ? this.src[idx] : this.src;
  }

  protected getExt(idx = 0): string {
    return Array.isArray(this.ext) ? this.ext[idx] : this.ext;
  }

  protected getDownloadTimeout(idx = 0): number | undefined {
    return this.isImageExt(Array.isArray(this.ext) ? this.ext[idx] : this.ext)
      ? this.imageTimeout
      : this.videoTimeout;
  }

  protected getMultipleMediaDownloadCB(setProgress: NonNullable<OptionBase['setProgress']>) {
    return (this.onDownloadCompleted ??= () => {
      setProgress((++this.downloaded / this.total) * 100);
    });
  }

  protected getPathTemplate(folderTemplate: string, filenameTemplate: string): string {
    return folderTemplate ? `${folderTemplate}/${filenameTemplate}` : filenameTemplate;
  }

  #replaceTemplate(template: string, data: Partial<TemplateData>): string {
    const re = new RegExp(
      `{(${SupportedTemplate.PLATFORM}|` +
        `${SupportedTemplate.ARTIST}|` +
        `${SupportedTemplate.ARTISTID}|` +
        `${SupportedTemplate.ID}|` +
        `${SupportedTemplate.PAGE}|` +
        `${SupportedTemplate.SCORE}|` +
        `${SupportedTemplate.TAGS}|` +
        `${SupportedTemplate.TITLE})}`,
      'g'
    );

    const path = template.replace(
      re,
      (match, templateName: Exclude<SupportedTemplate, SupportedTemplate.DATE>) => {
        if (!(templateName in data)) return match;
        const val = data[templateName];

        return !val ? match : this.normalizeString(val);
      }
    );

    const dateRe = new RegExp(`{(${SupportedTemplate.DATE})(\\((.+?)\\))?}`, 'g');

    return path.replace(
      dateRe,
      (match, _templateName: SupportedTemplate.DATE, _formatMatch: string, formatValue: string) => {
        if (!data.date) return match;
        const format = formatValue || 'YYYY-MM-DD';
        const date = data.date;

        return dayjs(date).format(format);
      }
    );
  }

  protected getSavePath(
    folderTemplate: string,
    filenameTemplate: string,
    ext: string,
    templateData: Partial<TemplateData>
  ): string {
    const path = this.#replaceTemplate(
      this.getPathTemplate(folderTemplate, filenameTemplate),
      templateData
    );

    return `${path}.${ext}`;
  }

  protected abstract getTemplateData(data?: Partial<TemplateData>): Partial<TemplateData>;

  abstract create(option: OptionBase): DownloadConfig | DownloadConfig[];
}

export interface IndexOption extends OptionBase {
  index: number;
}

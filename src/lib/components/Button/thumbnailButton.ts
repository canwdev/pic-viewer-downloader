import { historyDb } from '@/lib/db';
import { logger } from '@/lib/logger';
import btnStyle from '@/assets/styles/thumbnailButton.css?inline';
import { promptPageRange } from './pageRangeDialog';
import { t } from '@/lib/i18n';
import { env } from '@/lib/env';

const iconTypeMap: Record<string, string> = {
  init: '⬇️',
  loading: '⏳',
  progress: '⏳',
  complete: '✅',
  error: '❌'
};

export const enum ThumbnailBtnStatus {
  Init = 'init',
  Loading = 'loading',
  Progress = 'progress',
  Complete = 'complete',
  Error = 'error'
}

export const enum ThumbnailBtnType {
  Gallery = 'gallery',
  PixivMyBookmark = 'pixiv-my-bookmark',
  PixivHistory = 'pixiv-history',
  PixivPresentation = 'pixiv-presentation',
  PixivToolbar = 'pixiv-toolbar',
  PixivMangaViewer = 'pixiv-manga-viewer',
  Twitter = 'twitter',
  TwitterMedia = 'twitter-media',
}

export interface ThumbnailBtnProp {
  id: string | number;
  onClick: (btn: ThumbnailButton) => any;
  page?: number;
  type?: ThumbnailBtnType;
  shouldObserveDb?: boolean;
  /** 在下载按钮旁显示自定义页码下载按钮 */
  enableCustomDownload?: boolean;
  /** 作品总页数，只有大于 1 时才显示自定义页码按钮 */
  pageCount?: number;
  extraData?: Record<string, string> & {
    [K in keyof ThumbnailBtnProp]?: never;
  };
}

export class ThumbnailButton extends HTMLElement {
  private btn?: HTMLButtonElement;
  private customBtn?: HTMLButtonElement;
  private status: ThumbnailBtnStatus = ThumbnailBtnStatus.Init;
  private mediaId: string;
  private page?: number;
  private type?: ThumbnailBtnType;
  private onClick: ThumbnailBtnProp['onClick'];
  protected unsubscriber?: () => void;
  private connectedFlag = false;
  private shouldObserveDb = true;
  private enableCustomDownload = false;
  private pageCount = 0;
  private customPages?: number[];
  private firstFrameOnly = false;
  private progress = 0;
  private dirty = false;

  #downloadingId: string | null = null;
  #downloadingPage: number | undefined | null = null;

  constructor(props: ThumbnailBtnProp) {
    super();
    this.dispatchDownload = this.dispatchDownload.bind(this);
    this.dispatchCustomDownload = this.dispatchCustomDownload.bind(this);
    this.dispatchFirstFrameDownload = this.dispatchFirstFrameDownload.bind(this);
    this.onClick = props.onClick;

    // modifying `dataset` triggers `attributeChangedCallback`, so we should assign private value before dataset.
    this.mediaId = String(props.id);
    this.dataset.id = this.mediaId;

    if (props.type) {
      this.dataset.type = this.type = props.type;
    }

    if (props.page !== undefined) {
      this.page = this.toValidatedNumber(props.page);
      this.dataset.page = String(this.page);
    }

    props.shouldObserveDb !== undefined && (this.shouldObserveDb = props.shouldObserveDb);
    props.enableCustomDownload !== undefined &&
      (this.enableCustomDownload = props.enableCustomDownload);
    this.pageCount = props.pageCount ?? 0;

    if (props.extraData) {
      for (const key in props.extraData) {
        this.dataset[key] = props.extraData[key];
      }
    }
  }

  static get tagNameLowerCase() {
    return 'pdl-button';
  }

  static get observedAttributes() {
    return ['data-id', 'data-status', 'data-page', 'data-type', 'disabled'];
  }

  attributeChangedCallback(
    name: 'data-id' | 'data-status' | 'data-page' | 'data-type' | 'disabled',
    _oldValue: string | null,
    newValue: string | null
  ) {
    switch (name) {
      case 'data-id':
        this.updateId(newValue);
        break;
      case 'data-status':
        this.updateIcon(newValue);
        break;
      case 'data-page':
        this.updatePage(newValue);
        break;
      case 'data-type':
        this.resetType(newValue);
        break;
      case 'disabled':
        this.updateDisableStatus(newValue);
        break;
      default:
        break;
    }
  }

  #resetStatus() {
    this.hasAttribute('disabled') && this.removeAttribute('disabled');
    this.setStatus(ThumbnailBtnStatus.Init);
  }

  private toValidatedNumber(num: number | string): number {
    if (typeof num === 'string') {
      if (num !== '') {
        num = +num;
      } else {
        return logger.throw('Invalid argument: can not be "".', RangeError);
      }
    }

    if (num < 0 || !Number.isSafeInteger(num)) {
      return logger.throw(`Invalid number: ${num}, must be a non-negative integer.`, RangeError);
    }

    return num;
  }

  private resetType(newVal: string | null) {
    if (newVal === null && this.type === undefined) return;

    if (newVal !== this.type) {
      if (this.type === undefined) {
        delete this.dataset.type;
      } else {
        this.dataset.type = this.type;
      }
      logger.error('Changes to "data-type" is not allowed.');
    }
  }

  private updateId(id: string | null) {
    try {
      if (id === null) throw new Error('Attribute "data-id" is required.');

      this.mediaId = id;

      this.#resetStatus();
      this.#downloadingId && (this.#downloadingId = null);

      this.connectedFlag && this.shouldObserveDb && this.observeDb()();
    } catch (error) {
      logger.error(error);
      this.dataset.id = this.mediaId;
    }
  }

  private updateDisableStatus(val: string | null) {
    if (!this.connectedFlag) {
      this.dirty = true;
      return;
    }

    if (typeof val === 'string') {
      this.btn?.setAttribute('disabled', '');
      this.customBtn?.setAttribute('disabled', '');
    } else {
      this.btn?.removeAttribute('disabled');
      this.customBtn?.removeAttribute('disabled');
    }
  }

  private updatePage(page: string | null) {
    try {
      this.page = page === null ? undefined : this.toValidatedNumber(page);

      this.#downloadingPage && (this.#downloadingPage = null);

      this.#resetStatus();

      this.connectedFlag && this.shouldObserveDb && this.observeDb()();
    } catch (error) {
      logger.error(error);
      if (this.page === undefined) {
        delete this.dataset.page;
      } else {
        this.dataset.page = String(this.page);
      }
    }
  }

  private updateIcon(status: string | null) {
    // update status
    if (status === null) {
      status = ThumbnailBtnStatus.Init;
    } else if (status === ThumbnailBtnStatus.Init) {
      delete this.dataset.status;
      return;
    } else if (!(status in iconTypeMap)) {
      this.dataset.status = this.status;
      return;
    }
    this.status = status as ThumbnailBtnStatus;

    if (!this.connectedFlag) {
      this.dirty = true;
      return;
    }

    // update dom
    const iconEl = this.shadowRoot!.querySelector<HTMLElement>('.pdl-icon');
    if (iconEl) iconEl.textContent = iconTypeMap[status];
    iconEl?.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 200 });
  }

  private render() {
    let shadowRoot: ShadowRoot | null;
    if ((shadowRoot = this.shadowRoot) && !this.dirty) return;

    const statusIsProgress = this.status === ThumbnailBtnStatus.Progress;

    const titleAttr = env.isPixiv() ? ` title="${t('custom_download.first_frame_tips')}"` : '';

    shadowRoot ??= this.attachShadow({ mode: 'open' });
    shadowRoot.innerHTML = `<style>${btnStyle}</style><button class="pdl-thumbnail"${titleAttr} ${this.hasAttribute('disabled') ? 'disabled' : ''}>
      <span class="pdl-icon">${iconTypeMap[this.status]}</span>
      <span class="pdl-progress${statusIsProgress ? ' show' : ''}">${statusIsProgress ? `${this.progress}%` : ''}</span>
    </button>${
      this.enableCustomDownload
        ? `<button class="pdl-custom" title="自定义页码" ${this.pageCount > 1 ? '' : 'hidden'}>🔢</button>`
        : ''
    }`;
  }

  /** 更新作品总页数；只有大于 1 时才显示自定义页码按钮。 */
  public setCustomPageCount(pageCount: number) {
    this.pageCount = pageCount;
    this.customBtn && (this.customBtn.hidden = !(this.enableCustomDownload && pageCount > 1));
  }

  /** 取出本次自定义下载的页码（1-based），普通下载返回 undefined。 */
  public takeCustomPages() {
    const pages = this.customPages;
    this.customPages = undefined;
    return pages;
  }

  /** 取出本次是否只下载第一帧静态图，普通下载返回 false。 */
  public takeFirstFrameOnly() {
    const firstFrameOnly = this.firstFrameOnly;
    this.firstFrameOnly = false;
    return firstFrameOnly;
  }

  private async dispatchCustomDownload(evt?: MouseEvent) {
    evt?.preventDefault();
    evt?.stopPropagation();

    if (this.hasAttribute('disabled')) return;

    const pages = await promptPageRange();
    if (!pages) return;

    this.customPages = pages;
    this.dispatchDownload();
  }

  private dispatchFirstFrameDownload(evt?: MouseEvent) {
    if (!env.isPixiv()) return;

    evt?.preventDefault();
    evt?.stopPropagation();

    if (this.hasAttribute('disabled')) return;

    this.firstFrameOnly = true;
    this.dispatchDownload();
  }

  public dispatchDownload(evt?: MouseEvent) {
    evt?.preventDefault();
    evt?.stopPropagation();

    const firstFrameOnly = this.firstFrameOnly;
    const previousStatus = this.status;

    this.setAttribute('disabled', '');
    this.setStatus(ThumbnailBtnStatus.Loading);

    const id = (this.#downloadingId = this.mediaId);
    const page = (this.#downloadingPage = this.page);

    Promise.resolve(this.onClick(this))
      .then(
        () => {
          if (id === this.#downloadingId && page === this.#downloadingPage) {
            this.setStatus(firstFrameOnly ? previousStatus : ThumbnailBtnStatus.Complete);
            this.removeAttribute('disabled');
          }
        },
        (err: unknown) => {
          if (err) logger.error(err);

          if (id === this.#downloadingId && page === this.#downloadingPage) {
            this.setStatus(ThumbnailBtnStatus.Error);
            this.removeAttribute('disabled');
          }
        }
      )
      .finally(() => {
        this.firstFrameOnly = false;
        id === this.#downloadingId && (this.#downloadingId = null);
        page === this.#downloadingPage && (this.#downloadingPage = null);
      });
  }

  private observeDb() {
    return historyDb.subscribe(async () => {
      const id = this.mediaId;
      const page = this.page;

      const downloaded = await historyDb.has(id, page);

      // id or page may change during query.
      if (id !== this.mediaId || page !== this.page) return;

      if (this.status === ThumbnailBtnStatus.Complete) {
        !downloaded && this.setStatus(ThumbnailBtnStatus.Init);
      } else {
        downloaded && this.setStatus(ThumbnailBtnStatus.Complete);
      }
    });
  }

  connectedCallback() {
    this.render();
    this.dirty && (this.dirty = false);
    this.connectedFlag = true;
    this.btn = this.shadowRoot!.querySelector('button.pdl-thumbnail')!;
    this.btn.addEventListener('click', this.dispatchDownload);
    this.btn.addEventListener('contextmenu', this.dispatchFirstFrameDownload);

    this.customBtn =
      this.shadowRoot!.querySelector<HTMLButtonElement>('button.pdl-custom') ?? undefined;
    this.customBtn?.addEventListener('click', this.dispatchCustomDownload);

    this.shouldObserveDb && (this.unsubscriber = this.observeDb());
  }

  disconnectedCallback() {
    this.connectedFlag = false;
    this.btn?.removeEventListener('click', this.dispatchDownload);
    this.btn?.removeEventListener('contextmenu', this.dispatchFirstFrameDownload);
    this.customBtn?.removeEventListener('click', this.dispatchCustomDownload);
    this.unsubscriber?.();
  }

  public setProgress(progress: number, updateProgressbar = true) {
    if (progress < 0 || progress > 100) throw new RangeError('Value "progress" must between 0-100');
    if (this.mediaId !== this.#downloadingId || this.page !== this.#downloadingPage) return;

    this.progress = Math.floor(progress);

    if (this.status !== ThumbnailBtnStatus.Progress) {
      this.dataset.status = ThumbnailBtnStatus.Progress;
    }

    if (!this.connectedFlag) {
      this.dirty = true;
      return;
    }

    // update dom
    const span = this.shadowRoot!.querySelector<HTMLSpanElement>('.pdl-progress');
    if (!span) return;
    span.classList.add('show');
    span.textContent = `${this.progress}%`;
  }

  public removeProgress() {
    this.progress = 0;

    if (!this.connectedFlag) {
      this.dirty = true;
      return;
    }

    // update dom
    const span = this.shadowRoot!.querySelector<HTMLSpanElement>('.pdl-progress');

    if (!span || !span.classList.contains('show')) return;

    span.classList.remove('show');
    span.addEventListener(
      'transitionend',
      () => {
        span.textContent = '';
      },
      { once: true }
    );
  }

  public setStatus(newStatus: ThumbnailBtnStatus) {
    if (newStatus !== this.status) {
      if (newStatus === ThumbnailBtnStatus.Init) {
        delete this.dataset.status;
        return;
      }

      if (newStatus === ThumbnailBtnStatus.Progress) {
        this.setProgress(0);
        return;
      }

      this.removeProgress();
      this.dataset.status = newStatus;
    }
  }
}

customElements.define(ThumbnailButton.tagNameLowerCase, ThumbnailButton);

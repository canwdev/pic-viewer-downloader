import { logger } from '@/lib/logger';
import { previewSetting } from '@/lib/store/previewSetting';
import { pixivSetting, type PixivDownloadQuality } from '@/lib/store/pixivSetting';
import { fetchBlob, getCachedBlob } from '@/lib/downloader/resourceCache';
import { pixivApi } from '../api';
import type { ArtworkPage, UgoiraMeta } from '../types';
import { loadUgoiraFrames, UgoiraPlayer, type UgoiraFrames } from './ugoira';
import previewStyle from './style.css?inline';

const PREVIEW_DISTANCE = 30;
const PREVIEW_SIZE = 48;
const FULLSCREEN_PADDING = 5;
const PAGES_CACHE_SIZE = 16;
const META_CACHE_SIZE = 16;

const pagesCache = new Map<string, ArtworkPage[]>();
const ugoiraMetaCache = new Map<string, UgoiraMeta>();

function cachePages(id: string, pages: ArtworkPage[]) {
  pagesCache.delete(id);
  pagesCache.set(id, pages);

  while (pagesCache.size > PAGES_CACHE_SIZE) {
    const oldestKey = pagesCache.keys().next().value;
    if (oldestKey === undefined) break;
    pagesCache.delete(oldestKey);
  }
}

async function getPages(id: string): Promise<ArtworkPage[]> {
  const cached = pagesCache.get(id);
  if (cached) {
    // 刷新 LRU 顺序
    pagesCache.delete(id);
    pagesCache.set(id, cached);
    return cached;
  }

  const pages = await pixivApi.getArtworkPages(id);
  cachePages(id, pages);
  return pages;
}

/**
 * Pixiv 的 pages 接口只提供 original / regular / small 三档，
 * thumb（250px）由 small 的 URL 推导，保证多图时每一页都能拿到对应缩略图。
 */
function getPageUrl(page: ArtworkPage, quality: PixivDownloadQuality) {
  switch (quality) {
    case 'original':
      return page.urls.original;
    case 'regular':
      return page.urls.regular;
    case 'small':
      return page.urls.small;
    case 'thumb':
      return page.urls.small
        .replace(/\/c\/[^/]+\//, '/c/250x250_80_a2/')
        .replace('_master1200', '_square1200');
  }
}

async function getUgoiraMeta(id: string): Promise<UgoiraMeta> {
  const cached = ugoiraMetaCache.get(id);
  if (cached) {
    ugoiraMetaCache.delete(id);
    ugoiraMetaCache.set(id, cached);
    return cached;
  }

  const meta = await pixivApi.getUgoiraMeta(id);
  ugoiraMetaCache.set(id, meta);

  while (ugoiraMetaCache.size > META_CACHE_SIZE) {
    const oldestKey = ugoiraMetaCache.keys().next().value;
    if (oldestKey === undefined) break;
    ugoiraMetaCache.delete(oldestKey);
  }

  return meta;
}

interface PreviewImageData {
  /** 当前画质设置对应的图片，与下载使用的 URL 完全一致 */
  quality: string[];
  original: string[];
  /** 1200px 图片 */
  regular: string[];
  /** 540px 图片，作为所有大图的统一占位图 */
  small: string[];
  sizes: { width: number; height: number }[];
}

interface HoveredArtwork {
  link: HTMLAnchorElement;
  href: string;
}

/**
 * 卡片上已经有加载好的缩略图，可由它推导出同页的 540px 地址，
 * 无需等待 pages 接口就能先显示一张比例正确的低清预览图。
 */
function deriveFastPreviewUrl(thumbUrl: string): string {
  if (!thumbUrl || !thumbUrl.includes('_square1200') || !/\/c\/[^/]+\//.test(thumbUrl)) {
    return '';
  }

  return thumbUrl
    .replace(/\/c\/[^/]+\//, '/c/540x540_70/')
    .replace('_square1200', '_master1200');
}

function findCardThumbnail(link: HTMLAnchorElement): string {
  const img =
    link.querySelector('img') ??
    link.closest('li')?.querySelector('img') ??
    link.parentElement?.parentElement?.querySelector('img');

  return img?.currentSrc || img?.src || '';
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;

  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export interface PreviewDownloadRequest {
  id: string;
  /** 0-based 当前页码 */
  page: number;
  isUgoira: boolean;
  /** 预览中是否正在播放动图（否则动图仅预览第一帧） */
  animePreview: boolean;
}

function getArtworkId(link: HTMLAnchorElement): string | null {
  if (link.origin !== location.origin) return null;

  if (link.pathname === '/member_illust.php') {
    const id = new URLSearchParams(link.search).get('illust_id');
    return id && /^\d+$/.test(id) ? id : null;
  }

  const matched = link.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?artworks\/(\d+)\/?$/i);
  return matched?.[1] ?? null;
}

function hasUgoiraIndicator(root: ParentNode | null | undefined): boolean {
  if (!root) return false;

  return !!root.querySelector(
    [
      '.ugoku-illust',
      '[class*="ugoku-illust"]',
      'pixiv-icon[name="24/Play"]',
      '[data-testid="ugoira-icon"]',
      'svg[data-testid="ugoira-icon"]'
    ].join(',')
  );
}

function isUgoiraArtwork(link: HTMLAnchorElement, illustId: string): boolean {
  // 作品卡片的标题链接和缩略图链接同级，需要先找到缩略图链接。
  const card = link.closest('li') ?? link.parentElement?.parentElement ?? null;

  const thumbnail =
    (card &&
      Array.from(card.querySelectorAll<HTMLAnchorElement>('a[href]')).find(
        (candidate) => getArtworkId(candidate) === illustId && !!candidate.querySelector('img')
      )) ||
    link;

  // Pixiv 的 DOM 时有调整，尽量从缩略图、卡片、整个列表项多个层级查找动图标记。
  return (
    !!thumbnail.closest('.ugoku-illust') ||
    hasUgoiraIndicator(thumbnail) ||
    hasUgoiraIndicator(link.closest('figure')) ||
    hasUgoiraIndicator(card)
  );
}

export class PixivPreview {
  private host: HTMLDivElement | null = null;
  private image: HTMLImageElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private loading: HTMLDivElement | null = null;
  private progressBar: HTMLDivElement | null = null;
  private progressFill: HTMLSpanElement | null = null;
  private errorText: HTMLDivElement | null = null;
  private pageCount: HTMLDivElement | null = null;
  private pageText: HTMLSpanElement | null = null;

  private imageData: PreviewImageData | null = null;
  private player: UgoiraPlayer | null = null;
  private mediaKind: 'image' | 'ugoira' | null = null;
  private targetId = '';
  private isUgoira = false;
  private page = 0;
  private pageIndexes = new Map<string, number>();
  private naturalWidth = 0;
  private naturalHeight = 0;
  private currentImageUrl = '';
  private displayedImageUrl = '';
  private quickPreviewUrl = '';
  private quickPreviewActive = false;
  private imageObjectUrl: string | null = null;
  private imageRequestToken = 0;
  private imageAbort: AbortController | null = null;

  private visible = false;
  private scrollLocked = false;
  private loadToken = 0;
  private loadAbort: AbortController | null = null;

  private hovered: HoveredArtwork | null = null;
  private hoverTimer: number | null = null;
  private pointer = { x: 0, y: 0 };

  private started = false;

  private readonly preventScroll = (event: WheelEvent) => {
    event.preventDefault();

    // 鼠标仍停留在缩略图上时，将滚轮用于切换预览图。
    if (
      !this.visible ||
      !this.hovered ||
      this.isInsidePopup(event.target, event) ||
      !(event.target instanceof Node) ||
      !this.hovered.link.contains(event.target)
    ) {
      return;
    }

    this.turnPage(event.deltaY);
  };

  constructor(private readonly onDownload?: (request: PreviewDownloadRequest) => void) {
    this.handleMouseMove = this.handleMouseMove.bind(this);
    this.handleMouseOut = this.handleMouseOut.bind(this);
    this.handleHostClick = this.handleHostClick.bind(this);
    this.handleHostWheel = this.handleHostWheel.bind(this);
    this.handleHostMouseLeave = this.handleHostMouseLeave.bind(this);
    this.handleMediaClick = this.handleMediaClick.bind(this);
    this.handleImageLoad = this.handleImageLoad.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
  }

  public start() {
    if (this.started) return;

    this.started = true;
    document.addEventListener('mousemove', this.handleMouseMove, { passive: true });
    document.addEventListener('mouseout', this.handleMouseOut, { passive: true });
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    document.addEventListener('keydown', this.handleKeyDown, true);
  }

  public stop() {
    if (!this.started) return;

    this.started = false;
    document.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('mouseout', this.handleMouseOut);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    document.removeEventListener('keydown', this.handleKeyDown, true);

    this.clearHoverTimer();
    this.close();
  }

  private readonly handleVisibilityChange = () => {
    if (document.hidden) this.close();
  };

  private readonly handleKeyDown = (event: KeyboardEvent) => {
    if (!this.visible || !this.targetId || !this.mediaKind) return;
    if (event.repeat || event.isComposing) return;
    if (isEditableTarget(event.target)) return;

    const hasModifier = event.ctrlKey || event.metaKey || event.altKey;

    if (!hasModifier) {
      const delta =
        event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : event.key === 'ArrowRight' || event.key === 'ArrowDown'
            ? 1
            : 0;

      if (delta) {
        event.preventDefault();
        event.stopPropagation();
        this.turnPage(delta);
        return;
      }
    }

    const isD = event.key.toLowerCase() === 'd' && !hasModifier;
    const isRightCtrl = event.code === 'ControlRight';
    if (!isD && !isRightCtrl) return;

    event.preventDefault();
    event.stopPropagation();

    this.onDownload?.({
      id: this.targetId,
      page: this.page,
      isUgoira: this.isUgoira,
      animePreview: this.mediaKind === 'ugoira'
    });
  };

  private clearHoverTimer() {
    if (this.hoverTimer !== null) {
      clearTimeout(this.hoverTimer);
      this.hoverTimer = null;
    }
  }

  private isInsidePopup(target: EventTarget | null, event?: Event): boolean {
    if (!this.host) return false;
    if (event && event.composedPath().includes(this.host)) return true;
    return target instanceof Node && this.host.contains(target);
  }

  private handleMouseMove(event: MouseEvent) {
    if (!previewSetting.enablePreview) {
      this.leaveArtwork(null);
      return;
    }

    if (this.isInsidePopup(null, event)) return;

    this.pointer = { x: event.clientX, y: event.clientY };

    const link = (event.target as Element | null)?.closest?.('a[href]');
    const anchor = link instanceof HTMLAnchorElement ? link : null;
    const illustId = anchor ? getArtworkId(anchor) : null;

    if (!illustId || !anchor) {
      this.leaveArtwork(event.relatedTarget instanceof Node ? event.relatedTarget : null);
      return;
    }

    const href = anchor.href;
    if (this.hovered && this.hovered.link === anchor && this.hovered.href === href) {
      if (!anchor.isConnected || anchor.href !== href) {
        this.leaveArtwork(null);
      } else if (this.visible) {
        this.position();
      }
      return;
    }

    this.leaveArtwork(null);

    if (!anchor.isConnected) return;

    const isUgoira = isUgoiraArtwork(anchor, illustId);

    this.hovered = { link: anchor, href };

    const quickUrl = isUgoira ? '' : deriveFastPreviewUrl(findCardThumbnail(anchor));

    const open = () => {
      if (!anchor.isConnected || anchor.href !== href) return;
      this.open(illustId, isUgoira, quickUrl);
    };

    if (previewSetting.previewDelay <= 0) {
      open();
      return;
    }

    this.hoverTimer = window.setTimeout(() => {
      this.hoverTimer = null;
      open();
    }, previewSetting.previewDelay);
  }

  private handleMouseOut(event: MouseEvent) {
    if (!this.hovered) return;

    const target = event.target;
    if (!(target instanceof Node) || !this.hovered.link.contains(target)) return;

    const relatedTarget = event.relatedTarget;
    const leavesLink = !(relatedTarget instanceof Node && this.hovered.link.contains(relatedTarget));
    if (!leavesLink) return;

    if (this.isInsidePopup(relatedTarget, event)) return;

    this.leaveArtwork(relatedTarget instanceof Node ? relatedTarget : null);
  }

  private leaveArtwork(relatedTarget: Node | null) {
    this.clearHoverTimer();

    if (!this.hovered) {
      if (!this.isInsidePopup(relatedTarget)) this.close();
      return;
    }

    this.hovered = null;

    if (!this.isInsidePopup(relatedTarget)) {
      this.close();
    }
  }

  private open(illustId: string, isUgoira: boolean, quickPreviewUrl = '') {
    this.close();

    this.targetId = illustId;
    this.isUgoira = isUgoira;
    this.mediaKind = isUgoira && previewSetting.enableAnimePreview ? 'ugoira' : 'image';
    this.page = this.pageIndexes.get(illustId) ?? 0;
    this.naturalWidth = 0;
    this.naturalHeight = 0;
    // 第 0 页才有卡片缩略图可用，翻页后用正式的 pages 数据。
    this.quickPreviewUrl = this.page === 0 ? quickPreviewUrl : '';

    this.createHost();
    this.setVisible(true);

    const token = ++this.loadToken;
    this.loadAbort = new AbortController();

    if (isUgoira) {
      if (previewSetting.enableAnimePreview) {
        this.loadUgoira(illustId, token);
      } else {
        this.loadUgoiraFirstFrame(illustId, token);
      }
    } else {
      this.loadImages(illustId, token);
    }
  }

  private createHost() {
    const host = document.createElement('div');
    host.className = 'pp-main';
    host.setAttribute('illustId', this.targetId);
    host.style.position = 'fixed';
    host.style.display = 'none';
    host.style.width = `${PREVIEW_SIZE}px`;
    host.style.height = `${PREVIEW_SIZE}px`;

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${previewStyle}</style>
      <div class="pp-inner">
        <div class="pp-loading"><span class="pp-spinner"></span></div>
        <img class="pp-image" alt="" />
        <canvas class="pp-image"></canvas>
        <div class="pp-error"></div>
        <div class="pp-pageCount">
          <svg viewBox="0 0 9 10" aria-hidden="true"><path d="M8,3 C8.55228475,3 9,3.44771525 9,4 L9,9 C9,9.55228475 8.55228475,10 8,10 L3,10 C2.44771525,10 2,9.55228475 2,9 L6,9 C7.1045695,9 8,8.1045695 8,7 L8,3 Z M1,1 L6,1 C6.55228475,1 7,1.44771525 7,2 L7,7 C7,7.55228475 6.55228475,8 6,8 L1,8 C0.44771525,8 0,7.55228475 0,7 L0,2 C0,1.44771525 0.44771525,1 1,1 Z"></path></svg>
          <span class="pp-page">0/0</span>
        </div>
        <div class="pp-progressbar"><span class="pp-progressbar-fill"></span></div>
      </div>`;

    this.host = host;
    this.image = shadow.querySelector('img.pp-image');
    this.canvas = shadow.querySelector('canvas.pp-image');
    this.loading = shadow.querySelector('.pp-loading');
    this.progressBar = shadow.querySelector('.pp-progressbar');
    this.progressFill = shadow.querySelector('.pp-progressbar-fill');
    this.errorText = shadow.querySelector('.pp-error');
    this.pageCount = shadow.querySelector('.pp-pageCount');
    this.pageText = shadow.querySelector('.pp-page');

    this.image!.addEventListener('load', this.handleImageLoad);
    this.image!.addEventListener('click', this.handleMediaClick);
    this.canvas!.addEventListener('click', this.handleMediaClick);

    host.addEventListener('click', this.handleHostClick);
    host.addEventListener('wheel', this.handleHostWheel, { passive: false });
    host.addEventListener('mouseleave', this.handleHostMouseLeave);

    document.body.appendChild(host);

    // 打开预览即显示底部进度条（动图与图片都适用）。
    this.showProgressBar();

    if (this.quickPreviewUrl && this.image) {
      this.quickPreviewActive = true;
      this.image.src = this.quickPreviewUrl;
    }

    this.positionLoading();
  }

  private showLoading(progress?: number) {
    // 已经有图（占位图 / 上一页）在显示时隐藏转圈，避免遮住画面。
    if (this.loading) {
      this.loading.classList.toggle(
        'spinner-hidden',
        !!this.image?.classList.contains('visible')
      );
      this.loading.style.display = 'flex';
    }

    this.showProgressBar(progress);
  }

  private hideLoading() {
    if (this.loading) {
      this.loading.style.display = 'none';
      this.loading.classList.remove('spinner-hidden');
    }

    this.hideProgressBar();
  }

  /** 占位图已显示：只收起转圈，底部进度条继续显示目标图的进度。 */
  private hideSpinner() {
    if (this.loading) this.loading.style.display = 'none';
  }

  private showProgressBar(progress?: number) {
    if (this.progressBar) this.progressBar.style.display = 'block';
    this.setLoadingProgress(progress);
  }

  private hideProgressBar() {
    if (this.progressBar) this.progressBar.style.display = 'none';
    this.setLoadingProgress();
  }

  private setLoadingProgress(progress?: number) {
    if (!this.progressFill) return;

    const value = progress === undefined ? 0 : Math.min(Math.max(progress, 0), 100);
    this.progressFill.style.width = `${value}%`;
  }

  private positionLoading() {
    if (!this.host) return;

    if (previewSetting.previewFullScreen && this.visible) {
      this.sizeFullscreenHost();
      return;
    }

    const { width: viewportWidth, height: viewportHeight } = this.viewportSize;
    const left =
      this.pointer.x > viewportWidth / 2
        ? this.pointer.x - PREVIEW_DISTANCE - PREVIEW_SIZE
        : this.pointer.x + PREVIEW_DISTANCE;
    const top = clamp(
      this.pointer.y - PREVIEW_SIZE / 2,
      FULLSCREEN_PADDING,
      viewportHeight - PREVIEW_SIZE - FULLSCREEN_PADDING
    );

    this.host.style.left = `${left}px`;
    this.host.style.top = `${top}px`;
  }

  private get viewportSize() {
    return {
      width: document.documentElement.clientWidth || window.innerWidth,
      height: document.documentElement.clientHeight || window.innerHeight
    };
  }

  private sizeFullscreenHost() {
    if (!this.host) return;

    const { width, height } = this.viewportSize;
    this.host.style.left = `${FULLSCREEN_PADDING}px`;
    this.host.style.top = `${FULLSCREEN_PADDING}px`;
    this.host.style.width = `${width - FULLSCREEN_PADDING * 2}px`;
    this.host.style.height = `${height - FULLSCREEN_PADDING * 2}px`;
  }

  private position() {
    if (!this.host) return;

    if (previewSetting.previewFullScreen && this.visible) {
      this.sizeFullscreenHost();
    }

    if (!this.naturalWidth || !this.naturalHeight) {
      this.positionLoading();
      return;
    }

    const { width: viewportWidth, height: viewportHeight } = this.viewportSize;
    const fullscreen = previewSetting.previewFullScreen && this.visible;
    const ratio = this.naturalWidth / this.naturalHeight;

    let mediaWidth: number;
    let mediaHeight: number;

    if (fullscreen) {
      mediaWidth = viewportWidth - FULLSCREEN_PADDING * 2 - 16;
      mediaHeight = mediaWidth / ratio;

      if (mediaHeight > viewportHeight - FULLSCREEN_PADDING * 2 - 16) {
        mediaHeight = viewportHeight - FULLSCREEN_PADDING * 2 - 16;
        mediaWidth = mediaHeight * ratio;
      }

      this.sizeFullscreenHost();
    } else {
      const availableWidth =
        (this.pointer.x > viewportWidth / 2
          ? this.pointer.x
          : viewportWidth - this.pointer.x) -
        PREVIEW_DISTANCE -
        8;

      mediaWidth = Math.max(availableWidth, PREVIEW_SIZE);
      mediaHeight = mediaWidth / ratio;

      const maxHeight = viewportHeight - FULLSCREEN_PADDING * 2 - 8;
      if (mediaHeight > maxHeight) {
        mediaHeight = maxHeight;
        mediaWidth = mediaHeight * ratio;
      }

      const hostWidth = mediaWidth + 4;
      const hostHeight = mediaHeight + 4;
      const left =
        this.pointer.x > viewportWidth / 2
          ? this.pointer.x - PREVIEW_DISTANCE - hostWidth
          : this.pointer.x + PREVIEW_DISTANCE;
      const top = clamp(
        this.pointer.y - hostHeight / 2,
        FULLSCREEN_PADDING,
        viewportHeight - hostHeight - FULLSCREEN_PADDING
      );

      this.host.style.left = `${left}px`;
      this.host.style.top = `${top}px`;
      this.host.style.width = `${hostWidth}px`;
      this.host.style.height = `${hostHeight}px`;
    }

    this.setMediaSize(mediaWidth, mediaHeight);
  }

  private setMediaSize(width: number, height: number) {
    if (this.mediaKind === 'image' && this.image) {
      this.image.style.width = `${width}px`;
      this.image.style.height = `${height}px`;
    } else if (this.mediaKind === 'ugoira' && this.canvas) {
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
    }
  }

  private setVisible(visible: boolean) {
    if (!this.host) return;

    this.visible = visible;
    this.host.style.display = visible ? 'block' : 'none';

    if (visible) {
      if (previewSetting.previewFullScreen) {
        this.host.style.backgroundColor = 'rgba(255, 255, 255, 0.5)';
      } else {
        this.host.style.backgroundColor = 'transparent';
      }

      if (this.naturalWidth && this.naturalHeight) {
        this.position();
      } else {
        this.positionLoading();
      }
    } else {
      this.host.style.backgroundColor = 'transparent';
    }

    this.updateScrollLock();
  }

  private updateScrollLock() {
    const shouldLock =
      this.visible &&
      (previewSetting.previewFullScreen || previewSetting.scrollLockWhenPreview);

    if (shouldLock && !this.scrollLocked) {
      window.addEventListener('wheel', this.preventScroll, { passive: false });
      this.scrollLocked = true;
    } else if (!shouldLock && this.scrollLocked) {
      window.removeEventListener('wheel', this.preventScroll);
      this.scrollLocked = false;
    }
  }

  private async loadImages(illustId: string, token: number) {
    try {
      const pages = await getPages(illustId);
      if (!this.isCurrent(token, illustId) || !this.image) return;

      // 卡片 DOM 判断可能失效：pages 里出现 _ugoiraN 时按动图处理。
      const isUgoira = pages.some((page) => /ugoira\d+/i.test(page.urls.original));
      this.isUgoira = isUgoira;
      if (isUgoira) {
        if (previewSetting.enableAnimePreview) {
          this.mediaKind = 'ugoira';
          await this.loadUgoira(illustId, token);
        } else {
          this.renderUgoiraFirstFrame(pages, illustId);
        }

        return;
      }

      const quality = pixivSetting.downloadQuality;
      const qualityUrls = pages.map((page) => getPageUrl(page, quality));

      if (!this.isCurrent(token, illustId) || !this.image) return;
      const original = pages.map((page) => page.urls.original);

      if (!qualityUrls.length) throw new Error('No preview image available.');

      this.imageData = {
        quality: qualityUrls,
        original,
        regular: pages.map((page) => page.urls.regular),
        small: pages.map((page) => page.urls.small),
        sizes: pages.map((page) => ({ width: page.width, height: page.height }))
      };
      this.page = clamp(this.page, 0, qualityUrls.length - 1);
      this.pageIndexes.set(illustId, this.page);

      this.renderCurrentPage(true);
    } catch (error) {
      if (!this.isCurrent(token, illustId)) return;
      if (error instanceof DOMException && error.name === 'AbortError') return;
      this.showError(error);
    }
  }

  private async loadUgoiraFirstFrame(illustId: string, token: number) {
    try {
      const pages = await getPages(illustId);
      if (!this.isCurrent(token, illustId) || !this.image) return;

      this.renderUgoiraFirstFrame(pages, illustId);
    } catch (error) {
      if (!this.isCurrent(token, illustId)) return;
      if (error instanceof DOMException && error.name === 'AbortError') return;
      this.showError(error);
    }
  }

  private renderUgoiraFirstFrame(pages: ArtworkPage[], illustId: string) {
    const page = pages[0];
    if (!page) throw new Error('No preview image available.');

    // 与下载动图第一帧一致：直接使用第一帧的原图地址。
    const url = page.urls.original;

    this.isUgoira = true;
    this.mediaKind = 'image';
    this.imageData = {
      quality: [url],
      original: [url],
      regular: [page.urls.regular],
      small: [page.urls.small],
      sizes: [{ width: page.width, height: page.height }]
    };
    this.page = 0;
    this.pageIndexes.set(illustId, 0);
    this.renderCurrentPage(true);
  }

  private startUgoira(illustId: string, token: number, data: UgoiraFrames) {
    if (!this.isCurrent(token, illustId) || !this.canvas) return;
    if (this.player || !data.width || !data.height) return;

    this.isUgoira = true;
    this.naturalWidth = data.width;
    this.naturalHeight = data.height;

    // 首帧已就绪：先播放，底部进度条继续展示剩余帧的加载进度。
    this.hideSpinner();
    // 如果此前误判成普通图片、已经显示过静态占位图，这里要把 img 隐藏掉。
    this.image?.classList.remove('visible');
    this.quickPreviewActive = false;
    this.image?.removeAttribute('src');
    this.canvas.classList.add('visible');
    this.canvas.setAttribute('width', String(data.width));
    this.canvas.setAttribute('height', String(data.height));

    this.player = new UgoiraPlayer(this.canvas, data);
    this.player.start();

    this.updateBadges();
    this.position();
  }

  private async loadUgoira(illustId: string, token: number) {
    try {
      const meta = await getUgoiraMeta(illustId);
      if (!this.isCurrent(token, illustId) || !this.canvas) return;

      const data = await loadUgoiraFrames(illustId, meta, {
        source: meta.src,
        signal: this.loadAbort?.signal,
        onProgress: (progress) => {
          if (this.isCurrent(token, illustId)) this.setLoadingProgress(progress);
        },
        onFirstFrame: (frames) => this.startUgoira(illustId, token, frames)
      });

      if (!this.isCurrent(token, illustId) || !this.canvas) return;

      // 帧缓存命中或并发请求时首帧回调可能不会触发，这里兜底启动。
      if (!this.player) this.startUgoira(illustId, token, data);
      if (!this.player) return;

      this.hideLoading();
      this.position();
    } catch (error) {
      if (!this.isCurrent(token, illustId)) return;
      if (error instanceof DOMException && error.name === 'AbortError') return;
      this.showError(error);
    }
  }

  private isCurrent(token: number, illustId: string) {
    return (
      token === this.loadToken &&
      this.targetId === illustId &&
      this.started &&
      !!this.host &&
      !!this.host.isConnected
    );
  }

  private renderCurrentPage(initial = false) {
    if (!this.image || !this.imageData) return;

    const { quality } = this.imageData;
    const url = quality[this.page];
    if (!url) return;

    if (initial) {
      // 已显示低清快速预览时不要先隐藏，避免闪白。
      if (!this.quickPreviewActive) this.image.classList.remove('visible');
      if (this.errorText) this.errorText.classList.remove('visible');
    }

    const placeholderUrl = this.getPlaceholderUrl(url);
    const needsNetwork =
      this.currentImageUrl !== url &&
      !getCachedBlob(url) &&
      (!placeholderUrl || !getCachedBlob(placeholderUrl));

    // 目标图已在缓存中会立刻替换，不必闪一下进度。
    if (!getCachedBlob(url) && (initial || needsNetwork || !this.image.classList.contains('visible'))) {
      this.showLoading();
    }

    void this.updateImageSource(url, placeholderUrl);

    const size = this.imageData.sizes[this.page];
    if (size?.width && size?.height) {
      this.naturalWidth = size.width;
      this.naturalHeight = size.height;
      this.position();
    }

    this.updateBadges();
  }

  /**
   * 目标图较大（原图 / 1200px）时统一先用 540px 图占位，
   * 这样滚动加载出来的作品、以及多图的每一页都能立刻看到画面。
   * 目标本身是 540px 或更小时不需要占位。
   */
  private getPlaceholderUrl(targetUrl: string, page = this.page) {
    if (!this.imageData) return;

    const { original, regular, small } = this.imageData;
    const smallUrl = small[page];

    if (!smallUrl || targetUrl === smallUrl) return;

    const needsPlaceholder = targetUrl === original[page] || targetUrl === regular[page];
    return needsPlaceholder ? smallUrl : undefined;
  }

  /** 当前图片真正加载完成后再预加载下一张的占位图，避免与当前页争抢带宽。 */
  private preloadNextImage() {
    if (!this.imageData || this.mediaKind !== 'image') return;

    const nextPage = this.page + 1;
    if (nextPage >= this.imageData.quality.length) return;

    const targetUrl = this.imageData.quality[nextPage];

    // 下一张直接按目标画质预加载，翻页时即可立即显示。
    void fetchBlob(targetUrl).catch(() => {});
  }

  private setImageBlob(url: string, blob: Blob) {
    if (!this.image) return;

    this.displayedImageUrl = url;
    this.quickPreviewActive = false;

    const objectUrl = URL.createObjectURL(blob);
    const previousObjectUrl = this.imageObjectUrl;
    this.imageObjectUrl = objectUrl;
    this.image.src = objectUrl;

    if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl);
  }

  private async updateImageSource(targetUrl: string, placeholderUrl?: string) {
    if (!this.image || this.currentImageUrl === targetUrl) return;

    // 放弃上一张还没下完的请求，把带宽让给当前要显示的图片。
    this.imageAbort?.abort();
    const abort = (this.imageAbort = new AbortController());
    const { signal } = abort;

    const token = ++this.imageRequestToken;
    this.currentImageUrl = targetUrl;
    let displayedPlaceholder = false;

    // 快速预览图与目标画质相同（都选了 540px）时直接复用，不再重复下载。
    if (this.quickPreviewActive && this.quickPreviewUrl === targetUrl) {
      this.quickPreviewActive = false;
      this.displayedImageUrl = targetUrl;
      this.hideLoading();
      return;
    }

    // 卡片推导出的 540px 已经在显示时，无需再取一次同样的占位图。
    if (this.quickPreviewActive && placeholderUrl === this.quickPreviewUrl) {
      this.displayedImageUrl = placeholderUrl;
      this.quickPreviewActive = false;
      displayedPlaceholder = true;
      placeholderUrl = undefined;
    }

    try {
      if (placeholderUrl && placeholderUrl !== targetUrl && !getCachedBlob(targetUrl)) {
        const placeholderBlob = await fetchBlob(placeholderUrl, {
          signal,
          onProgress: (progress) => {
            if (token === this.imageRequestToken) this.setLoadingProgress(progress);
          }
        });
        if (token !== this.imageRequestToken || !this.image) return;

        this.setImageBlob(placeholderUrl, placeholderBlob);
        displayedPlaceholder = true;

        // 占位图显示后，在后台继续加载目标画质；不遮挡当前画面。
        this.setLoadingProgress();
        const targetBlob = await fetchBlob(targetUrl, {
          signal,
          onProgress: (progress) => {
            if (token === this.imageRequestToken) this.setLoadingProgress(progress);
          }
        });
        if (token !== this.imageRequestToken || !this.image) return;

        this.setImageBlob(targetUrl, targetBlob);
      } else {
        const blob = await fetchBlob(targetUrl, {
          signal,
          onProgress: (progress) => {
            if (token === this.imageRequestToken) this.setLoadingProgress(progress);
          }
        });
        if (token !== this.imageRequestToken || !this.image) return;

        this.setImageBlob(targetUrl, blob);
      }
    } catch (error) {
      if (token !== this.imageRequestToken) return;
      if (error instanceof DOMException && error.name === 'AbortError') return;

      if (displayedPlaceholder) {
        logger.warn('Failed to load the selected preview quality, keep placeholder.', error);
        this.hideLoading();
        return;
      }

      this.currentImageUrl = '';
      this.showError(error);
    }
  }

  private updateBadges() {
    if (!this.pageCount || !this.pageText) return;

    if (this.mediaKind === 'ugoira') {
      this.pageCount.style.display = 'none';
      return;
    }

    const pageCount = this.imageData?.quality.length ?? 0;
    this.pageCount.style.display = pageCount > 1 ? 'flex' : 'none';
    this.pageText.textContent = `${this.page + 1}/${pageCount}`;
  }

  private handleImageLoad() {
    if (!this.image || !this.host) return;

    this.naturalWidth = this.image.naturalWidth;
    this.naturalHeight = this.image.naturalHeight;

    if (!this.naturalWidth || !this.naturalHeight) return;

    if (this.quickPreviewActive) this.displayedImageUrl = this.quickPreviewUrl;

    this.image.classList.add('visible');
    if (this.errorText) this.errorText.classList.remove('visible');

    // 只有当目标画质真正显示出来才结束加载态；
    // 显示的是占位图（540px）时，继续在中间展示目标图的加载百分比。
    if (this.displayedImageUrl === this.currentImageUrl) {
      this.hideLoading();
    } else {
      // 占位图已显示：收起转圈，底部进度条继续展示目标图进度。
      this.hideSpinner();
      this.showProgressBar();
    }

    this.position();

    if (this.displayedImageUrl === this.currentImageUrl) {
      this.preloadNextImage();
    }
  }

  private showError(error: unknown) {
    logger.error(error);

    this.hideLoading();
    if (this.image) this.image.classList.remove('visible');
    if (this.canvas) this.canvas.classList.remove('visible');

    if (this.errorText) {
      this.errorText.textContent = error instanceof Error ? error.message : String(error);
      this.errorText.classList.add('visible');
    }
  }

  private handleMediaClick(event: MouseEvent) {
    event.stopPropagation();

    if (this.mediaKind !== 'image' || !this.imageData) return;

    const { quality, original } = this.imageData;

    if (event.shiftKey) {
      event.preventDefault();
      const originalUrl = original[this.page];
      if (originalUrl) window.open(originalUrl, '_blank');
      return;
    }

    if (quality.length < 2) return;

    this.page = (this.page + 1) % quality.length;
    this.pageIndexes.set(this.targetId, this.page);
    this.renderCurrentPage();
  }

  private handleHostWheel(event: WheelEvent) {
    if (this.mediaKind !== 'image' || !this.imageData || this.imageData.quality.length < 2) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    this.turnPage(event.deltaY);
  }

  private turnPage(deltaY: number) {
    if (this.mediaKind !== 'image' || !this.imageData || this.imageData.quality.length < 2) {
      return;
    }

    const length = this.imageData.quality.length;
    const delta = deltaY > 0 ? 1 : -1;
    this.page = (this.page + delta + length) % length;
    this.pageIndexes.set(this.targetId, this.page);
    this.renderCurrentPage();
  }

  private handleHostClick(event: MouseEvent) {
    if (!previewSetting.previewFullScreen) return;

    const isMedia = event
      .composedPath()
      .some((target) => target instanceof HTMLElement && target.classList.contains('pp-image'));
    if (isMedia) return;

    event.preventDefault();
    event.stopPropagation();
    this.setVisible(false);
  }

  private handleHostMouseLeave() {
    this.hovered = null;
    this.close();
  }

  private close() {
    this.clearHoverTimer();
    this.loadToken++;
    this.loadAbort?.abort();
    this.loadAbort = null;
    this.imageRequestToken++;
    this.imageAbort?.abort();
    this.imageAbort = null;
    this.currentImageUrl = '';
    this.displayedImageUrl = '';
    this.quickPreviewUrl = '';
    this.quickPreviewActive = false;

    if (this.imageObjectUrl) {
      URL.revokeObjectURL(this.imageObjectUrl);
      this.imageObjectUrl = null;
    }

    this.player?.stop();
    this.player = null;
    this.imageData = null;
    this.mediaKind = null;
    this.targetId = '';
    this.isUgoira = false;

    if (this.image) {
      this.image.removeEventListener('load', this.handleImageLoad);
      this.image.removeEventListener('click', this.handleMediaClick);
      this.image.removeAttribute('src');
    }

    if (this.canvas) {
      this.canvas.removeEventListener('click', this.handleMediaClick);
    }

    if (this.host) {
      this.host.removeEventListener('click', this.handleHostClick);
      this.host.removeEventListener('wheel', this.handleHostWheel);
      this.host.removeEventListener('mouseleave', this.handleHostMouseLeave);
      this.host.remove();
    }

    this.host = null;
    this.image = null;
    this.canvas = null;
    this.loading = null;
    this.progressBar = null;
    this.progressFill = null;
    this.errorText = null;
    this.pageCount = null;
    this.pageText = null;
    this.visible = false;
    this.naturalWidth = 0;
    this.naturalHeight = 0;

    if (this.scrollLocked) {
      window.removeEventListener('wheel', this.preventScroll);
      this.scrollLocked = false;
    }
  }
}

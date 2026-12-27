import { watch } from 'vue';
import { SiteInject } from '../base';
import type { TemplateData } from '../base/downloadConfig';
import { historyDb, type HistoryData } from '@/lib/db';
import { logger } from '@/lib/logger';
import { downloader } from '@/lib/downloader';
import { downloadSetting } from '@/lib/store/downloadSetting';
import { clientSetting } from '@/lib/store/clientSetting';
import { twitterSetting } from '@/lib/store/twitterSetting';
import { ThumbnailBtnType, ThumbnailButton } from '@/lib/components/Button/thumbnailButton';
import {
  formatTwitterImage,
  getFileExtensionFromUrl,
  getTweetMeta,
  onTweetCapture,
  type TwitterMedia,
  type TwitterTweetMeta
} from './capture';
import { fetchTweetMetaFallback } from './api';
import { selectTweetTarget } from './quoteDialog';
import { TwitterDownloadConfig } from './downloadConfig';
import { isTwitterHost } from './network';
import { uploadTwitterConfigsToMonbooru } from './monbooru';

export { isTwitterHost };

function getStatusLink(container: HTMLElement): { id: string; screenName: string } | null {
  const links: HTMLAnchorElement[] = [];
  if (container instanceof HTMLAnchorElement && container.matches('a[href*="/status/"]')) {
    links.push(container);
  }
  links.push(...container.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]'));

  let fallback: { id: string; screenName: string } | null = null;
  for (const link of links) {
    const href = link.getAttribute('href') ?? '';
    const exact =
      /^\/([^/]+)\/status\/(\d+)$/.exec(href) ??
      /^https?:\/\/[^/]+\/([^/]+)\/status\/(\d+)$/.exec(href);
    if (exact) {
      return { screenName: exact[1], id: exact[2] };
    }
    if (!fallback) {
      const match = /\/status\/(\d+)/.exec(href);
      if (match) {
        const name = /^\/([^/]+)\/status\//.exec(href)?.[1];
        fallback = { screenName: name ?? 'twitter', id: match[1] };
      }
    }
  }
  return fallback;
}

function getTweetIdFromArticle(article: HTMLElement): string | undefined {
  return getStatusLink(article)?.id;
}

function getScreenNameFromArticle(article: HTMLElement): string {
  return getStatusLink(article)?.screenName ?? 'twitter';
}

function mediaSelector(): string {
  return '[data-testid="tweetPhoto"], [data-testid="videoPlayer"], [data-testid="videoComponent"], [data-engagement-action="media"], video, img[src*="pbs.twimg.com/media/"]';
}

function articleHasMedia(article: HTMLElement): boolean {
  return !!article.querySelector(mediaSelector());
}

function findMediaElements(article: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    article.querySelectorAll<HTMLElement>(
      '[data-testid="tweetPhoto"], [data-testid="videoPlayer"], [data-testid="videoComponent"], [data-engagement-action="media"]'
    )
  );

  for (const video of article.querySelectorAll('video')) {
    const container =
      video.closest<HTMLElement>('[data-press-control]') ??
      video.closest<HTMLElement>('[data-testid="videoPlayer"], [data-testid="videoComponent"]') ??
      video.parentElement;
    if (container) candidates.push(container);
  }

  const unique = Array.from(new Set(candidates));
  return unique.filter((el) => !unique.some((other) => other !== el && other.contains(el)));
}

function findActionGroup(article: HTMLElement): HTMLElement | null {
  const reply = article.querySelector('[data-testid="reply"], [data-engagement-action="reply"]');
  if (reply) {
    const group = reply.closest<HTMLElement>('div[role="group"]');
    if (group) return group;
  }
  const groups = Array.from(article.querySelectorAll<HTMLElement>('div[role="group"]'));
  return groups.find((group) => !group.hasAttribute('data-press-control')) ?? null;
}

function getMediaOwnerId(article: HTMLElement, mediaEl: HTMLElement, fallbackId: string): string {
  const link =
    (mediaEl instanceof HTMLAnchorElement && mediaEl.matches('a[href*="/status/"]')
      ? mediaEl
      : mediaEl.closest<HTMLAnchorElement>('a[href*="/status/"]')) ?? mediaEl;
  return getStatusLink(link)?.id ?? getStatusLink(article)?.id ?? fallbackId;
}

function extractTweetMetaFromElement(
  article: HTMLElement,
  id: string
): TwitterTweetMeta | null {
  const urls = new Set<string>();
  for (const img of article.querySelectorAll<HTMLImageElement>('img[src*="pbs.twimg.com/media/"]')) {
    if (img.src) urls.add(formatTwitterImage(img.src, 'orig'));
  }
  if (!urls.size) return null;

  const media: TwitterMedia[] = Array.from(urls).map((url) => ({
    url,
    ext: getFileExtensionFromUrl(url),
    type: 'photo'
  }));
  const screenName = getScreenNameFromArticle(article);
  const text = article.querySelector<HTMLElement>('[data-testid="tweetText"]')?.textContent?.trim() ??
    article.querySelector<HTMLElement>('[lang]')?.textContent?.trim() ?? '';

  return {
    id,
    src: media.map((item) => item.url),
    extendName: media.map((item) => item.ext),
    artist: screenName,
    title: text.split(/\r?\n/)[0].slice(0, 80) || screenName,
    tags: [],
    createDate: '',
    source: 'twitter',
    userId: '',
    text,
    tweetUrl: `https://x.com/${screenName}/status/${id}`,
    media,
    screenName
  };
}

function maybeRevealSensitive(article: HTMLElement) {
  if (!twitterSetting.autoExpandSensitive) return;
  if (article.dataset.pdlSensitiveClicked === 'true') return;

  const button = article.querySelector<HTMLElement>(
    'div[aria-labelledby] div[role="button"][tabindex="0"]:not([data-testid]) > div[dir] > span > span'
  );
  if (button) {
    article.dataset.pdlSensitiveClicked = 'true';
    button.click();
  }
}

const likeClickLocks = new Set<string>();

function isLikeButton(button: HTMLButtonElement): boolean {
  const testId = button.getAttribute('data-testid');
  if (testId === 'unlike') return false;
  if (button.getAttribute('aria-pressed') === 'true') return false;
  if (testId === 'like') return true;
  if (button.getAttribute('aria-pressed') !== 'false') return false;

  const label = (button.getAttribute('aria-label') ?? '').trim();
  if (!label) return false;
  if (label.includes('已点赞') || label.includes('取消点赞')) return false;
  if (label.endsWith('点赞')) return true;
  return /(?:^|[\s.])like$/i.test(label);
}

function findLikeButton(root: ParentNode): HTMLButtonElement | null {
  for (const button of root.querySelectorAll<HTMLButtonElement>('button')) {
    if (isLikeButton(button)) return button;
  }
  return null;
}

function findLikeButtonForTweet(article: HTMLElement, tweetId: string): HTMLButtonElement | null {
  if (getTweetIdFromArticle(article) !== tweetId) return null;

  const group = findActionGroup(article);
  if (group) {
    const button = findLikeButton(group);
    if (button) return button;
  }
  return findLikeButton(article);
}

function likeTweetFromDom(article: HTMLElement, tweetId: string): void {
  if (likeClickLocks.has(tweetId)) return;

  const button = findLikeButtonForTweet(article, tweetId);
  if (!button) return;

  // 防止连续下载同一推文的多个媒体时在状态更新前重复点击导致取消点赞。
  likeClickLocks.add(tweetId);
  window.setTimeout(() => likeClickLocks.delete(tweetId), 1500);
  button.click();
  logger.info('Liked tweet from DOM:', tweetId);
}

export class Twitter extends SiteInject {
  private observer?: MutationObserver;
  private scanScheduled = false;
  private readonly stopCaptureListener: () => void;

  static get hostname(): string[] {
    return ['twitter.com', 'x.com', 'mobile.x.com', 'mobile.twitter.com'];
  }

  constructor() {
    if (clientSetting.version === null) {
      downloadSetting.setDirectoryTemplate('twitter/{artist}');
      downloadSetting.setFilenameTemplate('{artist}_{id}_{page}');
    }
    super();
    this.stopCaptureListener = onTweetCapture(() => this.scheduleScan());
  }

  protected getSupportedTemplate(): Partial<TemplateData> {
    return TwitterDownloadConfig.supportedTemplate;
  }

  public inject(): void {
    super.inject();
    this.scan();
    watch(
      () => twitterSetting.autoExpandSensitive,
      (enabled) => {
        if (enabled) this.scheduleScan();
      }
    );
    this.observer = new MutationObserver(() => this.scheduleScan());
    this.observer.observe(document.body, { childList: true, subtree: true });
  }

  private scheduleScan() {
    if (this.scanScheduled) return;
    this.scanScheduled = true;
    setTimeout(() => {
      this.scanScheduled = false;
      this.scan();
    }, 0);
  }

  private scan() {
    if (!document.body) return;

    const articles = document.querySelectorAll<HTMLElement>('article');
    for (const article of articles) {
      maybeRevealSensitive(article);

      const id = getTweetIdFromArticle(article);
      if (!id) continue;
      if (!getTweetMeta(id) && !articleHasMedia(article)) continue;

      if (!article.querySelector('pdl-button[data-type="twitter"]')) {
        const group = findActionGroup(article);
        if (group) {
          const button = new ThumbnailButton({
            id,
            type: ThumbnailBtnType.Twitter,
            shouldObserveDb: false,
            onClick: (btn) => this.downloadTweet(article, id, btn)
          });
          button.style.display = 'inline-flex';
          group.appendChild(button);
        }
      }

      const mediaElements = findMediaElements(article);
      const ownerIds = mediaElements.map((mediaEl) => getMediaOwnerId(article, mediaEl, id));
      mediaElements.forEach((mediaEl, domIndex) => {
        if (mediaEl.querySelector('pdl-button[data-type="twitter-media"]')) return;
        const ownerId = ownerIds[domIndex];
        const ownerMedia = mediaElements.filter((_, index) => ownerIds[index] === ownerId);
        const indexInOwner = ownerMedia.indexOf(mediaEl);

        if (getComputedStyle(mediaEl).position === 'static') {
          mediaEl.style.position = 'relative';
        }
        const mediaBtn = new ThumbnailButton({
          id,
          type: ThumbnailBtnType.TwitterMedia,
          shouldObserveDb: false,
          onClick: (btn) => this.downloadTweet(article, id, btn, indexInOwner, ownerId)
        });
        mediaEl.appendChild(mediaBtn);
      });
    }

    const listItems = document.querySelectorAll<HTMLElement>(
      'li[role="listitem"], div[role="listitem"]'
    );
    for (const item of listItems) {
      if (item.closest('article') || item.querySelector('article')) continue;
      if (item.querySelector('pdl-button[data-type="twitter-media"]')) continue;
      if (!articleHasMedia(item)) continue;
      const status = getStatusLink(item);
      if (!status) continue;

      if (getComputedStyle(item).position === 'static') {
        item.style.position = 'relative';
      }
      const button = new ThumbnailButton({
        id: status.id,
        type: ThumbnailBtnType.TwitterMedia,
        shouldObserveDb: false,
        onClick: (btn) => this.downloadTweet(item, status.id, btn)
      });
      item.appendChild(button);
    }
  }

  private async fetchMissingMeta(id: string): Promise<TwitterTweetMeta | undefined> {
    const existing = getTweetMeta(id);
    const quote = existing?.quotedTweetId ? getTweetMeta(existing.quotedTweetId) : undefined;
    if (existing && (existing.media.length || quote?.media.length)) {
      return existing;
    }

    const fetched = await fetchTweetMetaFallback(id);
    return fetched ?? getTweetMeta(id);
  }

  private async resolveTarget(
    article: HTMLElement,
    id: string,
    targetIdHint?: string
  ): Promise<TwitterTweetMeta | null> {
    let main = await this.fetchMissingMeta(id);
    if (!main) {
      main = extractTweetMetaFromElement(article, id) ?? undefined;
    }
    if (!main) {
      throw new Error('未获取到该推文的媒体信息，请稍后重试或刷新页面');
    }

    let quoted = main.quotedTweetId ? getTweetMeta(main.quotedTweetId) : undefined;
    if (main.quotedTweetId && !quoted) {
      quoted = await this.fetchMissingMeta(main.quotedTweetId);
    }

    if (targetIdHint && targetIdHint !== id) {
      const hinted = targetIdHint === quoted?.id ? quoted : getTweetMeta(targetIdHint);
      if (hinted?.media.length) return hinted;
    }
    if (targetIdHint === id && main.media.length) {
      return main;
    }
    if (main.media.length && quoted?.media.length) {
      const choice = await selectTweetTarget(main, quoted);
      if (!choice) return null;
      return choice === 'quoted' ? quoted : main;
    }
    if (main.media.length) return main;
    if (quoted?.media.length) return quoted;

    const fallback = extractTweetMetaFromElement(article, id);
    if (fallback) return fallback;
    throw new Error('未获取到该推文的媒体信息，请滚动页面或刷新后重试');
  }

  private async downloadTweet(
    article: HTMLElement,
    id: string,
    btn: ThumbnailButton,
    mediaIndex?: number,
    targetIdHint?: string
  ) {
    try {
      const meta = await this.resolveTarget(article, id, targetIdHint);
      if (!meta) return;

      if (twitterSetting.likeOnDownload) {
        try {
          likeTweetFromDom(article, meta.id);
        } catch (error) {
          logger.warn('Failed to click like button:', error);
        }
      }

      const option = {
        ...downloadSetting,
        setProgress: (progress: number) => btn.setProgress(progress)
      };
      const downloadConfig = new TwitterDownloadConfig(meta);
      const configs =
        mediaIndex !== undefined && mediaIndex < meta.src.length
          ? downloadConfig.createAt(option, mediaIndex)
          : downloadConfig.createMulti(option);

      if (downloadSetting.saveDestination === 'monbooru') {
        await uploadTwitterConfigsToMonbooru(meta, configs, undefined, (progress) =>
          btn.setProgress(progress)
        );
      } else {
        await downloader.download(configs, { priority: 1 });
      }

      const historyData: HistoryData = {
        site: 'twitter',
        pid: meta.id,
        user: meta.artist,
        title: meta.title,
        comment: meta.text,
        tags: meta.tags
      };
      const userId = Number(meta.userId);
      if (Number.isFinite(userId) && userId > 0) {
        historyData.userId = userId;
      }
      if (mediaIndex !== undefined && meta.src.length > 1) {
        historyDb.add({ ...historyData, page: mediaIndex });
      } else {
        historyDb.add(historyData);
      }
    } catch (error) {
      this.toast({
        message: error instanceof Error ? error.message : String(error),
        type: 'error'
      });
      throw error;
    }
  }
}

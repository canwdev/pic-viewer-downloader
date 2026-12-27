import { SiteInject } from '../base';
import { historyDb, type HistoryData } from '@/lib/db';
import { pixivParser, type PixivIllustMeta, type PixivMeta } from './parser';
import { IllustType, type BookmarksRest, type Category } from './types';
import { downloader, type DownloadConfig } from '@/lib/downloader';
import { getSelfId } from './helpers/getSelfId';
import { regexp } from '@/lib/regExp';
import { pixivApi } from './api';
import { logger } from '@/lib/logger';
import { createThumbnailBtn } from './observerCB/createThumbnailBtn';
import { fixPixivPreviewer } from './helpers/fixPixivPreviewer';
import { createToolbarBtn } from './observerCB/artworksPage/toolbarButton';
import { createWorkExpanedViewBtn } from './observerCB/artworksPage/workExpanedViewButton';
import { createPresentationBtn } from './observerCB/artworksPage/presentationButton';
import { createPreviewModalBtn } from './observerCB/artworksPage/previewModalButton';
import { createMangaViewerBtn } from './observerCB/artworksPage/mangaViewerButton';
import { createUnlistedToolbar } from './observerCB/artworksPage/unlistedToolbar';
import { createTagListBtn } from './observerCB/userPage/tagListButton';
import { createFrequentTagBtn } from './observerCB/userPage/frequentTagButton';
import type { TagProps } from '@/lib/components/Pixiv/artworkTagButton';
import { ThumbnailBtnStatus, ThumbnailButton } from '@/lib/components/Button/thumbnailButton';
import { PixivDownloadConfig } from './downloadConfig';
import type { TemplateData } from '../base/downloadConfig';
import { t } from '@/lib/i18n';
import { downloadSetting } from '@/lib/store/downloadSetting';
import { PixivTagLocale, siteFeature } from '@/lib/store/siteFeature';
import { clientSetting } from '@/lib/store/clientSetting';
import { legacyConfig } from '@/lib/store/legacyConfig';
import { createHomeRecommendBtn } from './observerCB/createHomeRecommendBtn';
import { PixivPreview } from './preview';
import { enqueuePixivArtwork, isMonloaderEnabledAndConfigured } from './monloader';
import { uploadPixivConfigsToMonbooru } from './monbooru';

export class Pixiv extends SiteInject {
  private firstObserverCbRunFlag = true;
  private preview?: PixivPreview;
  protected useBatchDownload = this.app.initBatchDownloader({
    async avatar(url: string) {
      let userId: string;
      let matchReg: RegExpExecArray | null;

      if ((matchReg = regexp.series.exec(url))) {
        userId = matchReg[1];
      } else if ((matchReg = regexp.userPage.exec(url))) {
        userId = matchReg[1] || matchReg[2];
      } else {
        userId = getSelfId() ?? '';
      }

      if (!userId) return '';

      try {
        const userData = await pixivApi.getUserData(userId);
        return userData.imageBig;
      } catch (error) {
        logger.error(error);
        return '';
      }
    },

    parseMetaByArtworkId: (id) => {
      const tagLang = siteFeature.tagLocale ?? PixivTagLocale.JAPANESE;
      return pixivParser.parse(id, { tagLang, type: 'api' });
    },

    downloadArtworkByMeta: async (meta, signal) => {
      if (downloadSetting.saveDestination === 'monloader') {
        if (isMonloaderEnabledAndConfigured()) {
          await enqueuePixivArtwork(meta, signal);
        } else {
          const downloadConfigs = this.getDownloadConfig(meta);
          await uploadPixivConfigsToMonbooru(meta, downloadConfigs, signal);
        }
      } else {
        const downloadConfigs = this.getDownloadConfig(meta);
        await downloader.download(downloadConfigs, { signal });
      }

      const { comment, id, tags, artist, userId, title } = meta;
      const historyData: HistoryData = {
        pid: Number(id),
        user: artist,
        userId: Number(userId),
        title,
        comment,
        tags
      };
      historyDb.add(historyData);
    },

    filterOption: {
      filters: [
        {
          id: 'exclude_downloaded',
          type: 'exclude',
          name: () => t('downloader.category.filter.exclude_downloaded'),
          checked: false,
          fn(meta) {
            return !!meta.id && historyDb.has(meta.id);
          }
        },
        {
          id: 'illust',
          type: 'include',
          name: () => t('downloader.category.filter.pixiv_illust'),
          checked: true,
          fn(meta) {
            return meta.illustType === IllustType.illusts;
          }
        },
        {
          id: 'manga',
          type: 'include',
          name: () => t('downloader.category.filter.pixiv_manga'),
          checked: true,
          fn(meta) {
            return meta.illustType === IllustType.manga;
          }
        },
        {
          id: 'ugoira',
          type: 'include',
          name: () => t('downloader.category.filter.pixiv_ugoira'),
          checked: true,
          fn(meta) {
            return meta.illustType === IllustType.ugoira;
          }
        }
      ],
      enableTagFilter: true
    },

    pageOption: {
      self_bookmark_public: {
        name: () => t('downloader.download_type.pixiv_bookmark_public'),
        match(url) {
          const userIdMatch = regexp.userPage.exec(url);
          if (!userIdMatch) return false;

          const userId = userIdMatch[1] || userIdMatch[2];
          return userId === getSelfId();
        },
        filterInGenerator: true,
        fn: (pageRange, checkValidity) => {
          return pixivParser.bookmarkGenerator(pageRange, checkValidity, getSelfId());
        }
      },

      self_bookmark_private: {
        name: () => t('downloader.download_type.pixiv_bookmark_private'),
        match(url) {
          const userIdMatch = regexp.userPage.exec(url);
          if (!userIdMatch) return false;

          const userId = userIdMatch[1] || userIdMatch[2];
          return userId === getSelfId();
        },
        filterInGenerator: true,
        fn: (pageRange, checkValidity) => {
          return pixivParser.bookmarkGenerator(pageRange, checkValidity, getSelfId(), 'hide');
        }
      },

      user_page_works: {
        name: () => t('downloader.download_type.pixiv_works'),
        match: regexp.userPage,
        filterInGenerator: true,
        fn: (pageRange, checkValidity) => {
          const userIdMatch = regexp.userPage.exec(location.href)!;
          const userId = userIdMatch[1] || userIdMatch[2];

          return pixivParser.illustMangaGenerator(pageRange, checkValidity, userId);
        }
      },

      user_page_bookmark: {
        name: () => t('downloader.download_type.pixiv_bookmark'),
        match: regexp.userPage,
        filterInGenerator: true,
        fn: (pageRange, checkValidity) => {
          const userIdMatch = regexp.userPage.exec(location.href)!;
          const userId = userIdMatch[1] || userIdMatch[2];

          return pixivParser.bookmarkGenerator(pageRange, checkValidity, userId);
        }
      },

      follow_latest_all: {
        name: () => t('downloader.download_type.pixiv_follow_latest_all'),
        match: regexp.followLatest,
        filterInGenerator: true,
        fn: (pageRange, checkValidity) => {
          return pixivParser.followLatestGenerator(pageRange, checkValidity, 'all');
        }
      },

      follow_latest_r18: {
        name: () => t('downloader.download_type.pixiv_follow_latest_r18'),
        match: regexp.followLatest,
        filterInGenerator: true,
        fn: (pageRange, checkValidity) => {
          return pixivParser.followLatestGenerator(pageRange, checkValidity, 'r18');
        }
      },

      series: {
        name: () => t('downloader.download_type.pixiv_series'),
        match: regexp.series,
        filterInGenerator: true,
        fn: (pageRange, checkValidity) => {
          const matchSeries = regexp.series.exec(location.pathname)!;
          return pixivParser.seriesGenerator(pageRange, checkValidity, matchSeries[2]);
        }
      },

      tagged_artwork: {
        name: 'tagged_artwork',
        match: () => false, // use for user tag download
        filterInGenerator: true,
        fn: (
          pageRange: [start: number, end: number] | null,
          checkValidity: (meta: Partial<PixivMeta>) => Promise<boolean>,
          userId: string,
          category: Category,
          tag: string,
          bookmarkRest: BookmarksRest = 'show'
        ) => {
          if (category === 'bookmarks') {
            return pixivParser.taggedArtworkGenerator(
              pageRange,
              checkValidity,
              userId,
              category,
              tag,
              bookmarkRest
            );
          } else {
            return pixivParser.taggedArtworkGenerator(
              pageRange,
              checkValidity,
              userId,
              category,
              tag
            );
          }
        }
      }
    }
  });

  constructor() {
    if (clientSetting.version === null) {
      downloadSetting.setDirectoryTemplate(legacyConfig.folderPattern ?? 'pixiv/{artist}');
      downloadSetting.setFilenameTemplate(
        legacyConfig.filenamePattern ?? '{artist}_{title}_{id}_p{page}'
      );

      siteFeature.$update((state) => {
        return {
          ...state,
          tagLocale:
            (legacyConfig.tagLang as PixivTagLocale | undefined) ?? PixivTagLocale.JAPANESE
        };
      });
    }

    super();
  }

  static get hostname(): string {
    return 'www.pixiv.net';
  }

  public inject() {
    super.inject();

    this.downloadArtwork = this.downloadArtwork.bind(this);

    this.preview = new PixivPreview();
    this.preview.start();

    new MutationObserver((records) => {
      const addedElements: HTMLElement[] = records.flatMap((record) => {
        if (!record.addedNodes.length) return [];

        return Array.from(record.addedNodes).filter(
          (node): node is HTMLElement =>
            node.nodeType === Node.ELEMENT_NODE &&
            (node as HTMLElement).tagName.toLowerCase() !== ThumbnailButton.tagNameLowerCase &&
            (node as HTMLElement).tagName !== 'IMG'
        );
      });

      this.injectThumbnailButtons(addedElements);
      this.pageActions(addedElements);
    }).observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  protected getSupportedTemplate(): Partial<TemplateData> {
    return PixivDownloadConfig.supportedTemplate;
  }

  private injectThumbnailButtons(addedElements: HTMLElement[]) {
    if (!addedElements.length) return;

    //为小图添加下载按钮
    if (this.firstObserverCbRunFlag) {
      //排行榜页前50不是动态加载，第一次加载没有Pdlbtn
      createThumbnailBtn(document.querySelectorAll('a'), this.downloadArtwork);
      this.firstObserverCbRunFlag = false;
    } else {
      fixPixivPreviewer(addedElements);

      const thumbnails = addedElements.reduce((prev, current) => {
        //新增的node也没有pdlbtn
        return prev.concat(
          current instanceof HTMLAnchorElement
            ? [current]
            : Array.from(current.querySelectorAll('a'))
        );
      }, [] as HTMLAnchorElement[]);
      createThumbnailBtn(thumbnails, this.downloadArtwork);
    }
  }

  private pageActions(addedElements: HTMLElement[]) {
    const pathname = location.pathname;
    let param: RegExpExecArray | null;
    switch (true) {
      case !!(param = regexp.artworksPage.exec(pathname)): {
        const id = param[1];
        createToolbarBtn(id, this.downloadArtwork);
        createWorkExpanedViewBtn(id, this.downloadArtwork);
        createPresentationBtn(id, this.downloadArtwork);
        createPreviewModalBtn(id, this.downloadArtwork);
        createMangaViewerBtn(id, this.downloadArtwork);
        break;
      }
      case regexp.userPageTags.test(pathname): {
        const { downloading, batchDownload } = this.useBatchDownload();
        const handleDownload = (props: TagProps) => {
          const { userId, category, tag, rest } = props;
          return batchDownload('tagged_artwork', userId, category, tag, rest);
        };

        createFrequentTagBtn(downloading, handleDownload);
        createTagListBtn(downloading, handleDownload);
        break;
      }
      case regexp.historyPage.test(pathname): {
        createThumbnailBtn(
          document.querySelectorAll<HTMLSpanElement>('span[style]._history-item'),
          this.downloadArtwork
        );
        break;
      }
      case !!(param = regexp.unlisted.exec(pathname)): {
        const unlistedId = param[0];
        const canonicalUrlEL =
          document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]') ||
          document.head.querySelector<HTMLLinkElement>(
            'link[data-next-head][href^="https://www.pixiv.net/artworks/"]'
          );
        const canonicalUrl = canonicalUrlEL?.getAttribute('href');

        if (!canonicalUrl) throw new Error(`Cannot get canonical url for ${unlistedId}`);
        const id = regexp.artworksPage.exec(canonicalUrl)?.[1];
        if (!id) throw new Error(`Cannot get artwork id for ${unlistedId}`);

        createUnlistedToolbar(id, this.downloadArtwork, unlistedId);
        createWorkExpanedViewBtn(id, this.downloadArtwork, unlistedId);
        createPresentationBtn(id, this.downloadArtwork, unlistedId);
        createPreviewModalBtn(id, this.downloadArtwork, unlistedId);
        createMangaViewerBtn(id, this.downloadArtwork, unlistedId);
        break;
      }
      case pathname === '/' || pathname === '/en/': {
        createHomeRecommendBtn(addedElements, this.downloadArtwork);
        break;
      }
      default:
        break;
    }
  }

  protected isMultiImageMeta(
    meta: PixivIllustMeta<string | string[]>
  ): meta is PixivIllustMeta<string[]> {
    return Array.isArray(meta.src) && meta.src.length > 1;
  }

  protected getDownloadConfig(
    meta: PixivMeta,
    setProgress?: (progress: number) => void,
    page?: number
  ): DownloadConfig | DownloadConfig[] {
    const { tagLocale } = siteFeature;

    const option = {
      ...downloadSetting,
      useTranslatedTags: !!tagLocale && tagLocale !== PixivTagLocale.JAPANESE,
      setProgress
    };

    if ('ugoiraMeta' in meta) {
      return new PixivDownloadConfig(meta).createUgoiraMp4(option);
    }

    if (this.isMultiImageMeta(meta)) {
      if (page !== undefined) {
        return new PixivDownloadConfig(meta).create({
          ...option,
          index: page
        });
      }

      return new PixivDownloadConfig(meta).createMulti(option);
    }

    return new PixivDownloadConfig(meta).create(option);
  }

  protected async downloadArtwork(btn: ThumbnailButton) {
    const { id, page, unlistedId } = btn.dataset as {
      id: string;
      page?: string;
      unlistedId?: string;
    };

    return this.downloadArtworkById(id, {
      page: page !== undefined ? +page : undefined,
      pages: btn.takeCustomPages(),
      firstFrameOnly: btn.takeFirstFrameOnly(),
      unlistedId,
      onProgress: (progress: number) => {
        if (progress > 0) {
          btn.setProgress(progress);
        } else {
          btn.setStatus(ThumbnailBtnStatus.Loading);
        }
      }
    });
  }

  protected async downloadArtworkById(
    id: string,
    option: {
      /** 0-based 单页索引，用于预览弹窗 / 漫画阅读器等场景 */
      page?: number;
      /** 1-based 自定义页码，支持多页 */
      pages?: number[];
      /** 只下载动图的第一帧静态图 */
      firstFrameOnly?: boolean;
      unlistedId?: string;
      onProgress?: (progress: number) => void;
    } = {}
  ) {
    const { page: pageNum, pages, firstFrameOnly, unlistedId, onProgress } = option;

    const tagLang = siteFeature.tagLocale ?? PixivTagLocale.JAPANESE;
    const useTranslatedTags = !!tagLang && tagLang !== PixivTagLocale.JAPANESE;

    const pixivMeta: PixivMeta = !unlistedId
      ? await pixivParser.parse(id, { tagLang, type: 'api' })
      : await pixivParser.parse(unlistedId, { tagLang, type: 'unlisted' });

    const isUgoira = 'ugoiraMeta' in pixivMeta;
    const totalPages = isUgoira ? 1 : Array.isArray(pixivMeta.src) ? pixivMeta.src.length : 1;

    let selectedPages: number[] | undefined;

    if (firstFrameOnly) {
      // 非动图右键只下载第一张。
      selectedPages = [0];
    } else if (pages?.length) {
      // 动图没有“第几张图”的概念，自定义页码时直接按整个动图处理。
      if (isUgoira) {
        selectedPages = [0];
      } else {
        selectedPages = Array.from(
          new Set(pages.filter((page) => page >= 1 && page <= totalPages).map((page) => page - 1))
        ).sort((a, b) => a - b);

        if (!selectedPages.length) {
          alert(t('custom_download.out_of_range').replace('{total}', String(totalPages)));
          throw new Error(`Page out of range. Total pages: ${totalPages}.`);
        }
      }
    }

    const { comment, tags, artist, userId, title } = pixivMeta;
    const baseHistory: HistoryData = {
      pid: Number(id),
      user: artist,
      userId: Number(userId),
      title,
      comment,
      tags
    };
    if (unlistedId) {
      baseHistory.unlistedId = unlistedId;
    }

    const uploadDirect = async (configs: DownloadConfig | DownloadConfig[]) => {
      try {
        await uploadPixivConfigsToMonbooru(pixivMeta, configs, undefined, onProgress);
      } catch (error) {
        this.toast({
          message: error instanceof Error ? error.message : String(error),
          type: 'error'
        });
        throw error;
      }
    };

    if (downloadSetting.saveDestination === 'monloader') {
      if (firstFrameOnly && isUgoira) {
        const config = new PixivDownloadConfig(pixivMeta).createFirstFrame({
          ...downloadSetting,
          useTranslatedTags,
          setProgress: onProgress
        });
        await uploadDirect(config);
        return;
      }

      const useMonloader = isMonloaderEnabledAndConfigured();

      if (isUgoira) {
        if (useMonloader) {
          await enqueuePixivArtwork(pixivMeta);
        } else {
          await uploadDirect(this.getDownloadConfig(pixivMeta));
        }
        historyDb.add(baseHistory);
        return;
      }

      let targetPages = selectedPages;
      if (!targetPages && pageNum !== undefined && pageNum >= 0 && pageNum < totalPages) {
        targetPages = [pageNum];
      }

      if (!targetPages) {
        if (useMonloader) {
          await enqueuePixivArtwork(pixivMeta);
        } else {
          await uploadDirect(this.getDownloadConfig(pixivMeta));
        }
        historyDb.add(baseHistory);
        return;
      }

      const isPrefix = targetPages.every((page, index) => page === index);

      if (useMonloader && isPrefix) {
        const count = targetPages.length;
        if (count >= totalPages) {
          await enqueuePixivArtwork(pixivMeta);
          historyDb.add(baseHistory);
        } else {
          await enqueuePixivArtwork(pixivMeta, undefined, { maxItems: count });
          for (const page of targetPages) {
            historyDb.add({ ...baseHistory, page });
          }
        }
        return;
      }

      const configs = targetPages.flatMap((page) =>
        ([] as DownloadConfig[]).concat(this.getDownloadConfig(pixivMeta, undefined, page))
      );
      await uploadDirect(configs);

      if (targetPages.length === totalPages) {
        historyDb.add(baseHistory);
      } else {
        for (const page of targetPages) {
          historyDb.add({ ...baseHistory, page });
        }
      }
      return;
    }

    if (firstFrameOnly && isUgoira) {
      const downloadConfig = new PixivDownloadConfig(pixivMeta).createFirstFrame({
        ...downloadSetting,
        useTranslatedTags,
        setProgress: onProgress
      });

      await downloader.download(downloadConfig, { priority: 1 });
      return;
    }

    let downloadConfigs: DownloadConfig | DownloadConfig[];

    if (selectedPages && selectedPages.length > 1) {
      const pageProgress = new Map<number, number>();
      const reportProgress = (page: number, progress: number) => {
        pageProgress.set(page, progress);

        if (!onProgress) return;

        let total = 0;
        for (const value of pageProgress.values()) total += value;

        onProgress(total / selectedPages!.length);
      };

      const configs = selectedPages.flatMap((page) =>
        ([] as DownloadConfig[]).concat(
          this.getDownloadConfig(pixivMeta, (progress) => reportProgress(page, progress), page)
        )
      );

      downloadConfigs = configs;
    } else if (selectedPages) {
      downloadConfigs = this.getDownloadConfig(pixivMeta, onProgress, selectedPages[0]);
    } else {
      downloadConfigs = this.getDownloadConfig(pixivMeta, onProgress, pageNum);
    }

    await downloader.download(downloadConfigs, { priority: 1 });

    if (selectedPages) {
      if (selectedPages.length === totalPages) {
        historyDb.add(baseHistory);
      } else {
        for (const page of selectedPages) {
          historyDb.add({ ...baseHistory, page });
        }
      }
    } else {
      if (pageNum !== undefined) {
        baseHistory.page = Number(pageNum);
      }

      historyDb.add(baseHistory);
    }
  }
}

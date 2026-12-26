import { GM_xmlhttpRequest } from '$';
import { logger } from '@/lib/logger';
import { CancelError, RequestError, TimoutError } from '@/lib/error';
import { fileSaveAdapters } from './fileSaveAdapters';
import { getCachedBlob, getPendingBlob } from './resourceCache';
import { TaskQueue } from '@/lib/queue';
import {
  EVENT_FILE_HANDLE_NOT_FOUND,
  type FileHandleNotFoundEventDetail
} from '@/lib/globalEvents';
import {
  selectRootDirHandle,
  type FilenameConflictAction
} from './fileSaveAdapters/fileSystemAccess';

type XhrResult = [Error, null] | [null, Blob];

type DownloadOption = { signal?: AbortSignal; priority?: number };

interface DownloadScope {
  controllers: Map<AbortSignal, AbortController>;
}

const activeDownloadScopes = new Set<DownloadScope>();
const signalParents = new WeakMap<AbortSignal, AbortSignal>();

/** 获取下载调用链的根 signal，供批量下载识别任务。 */
export function getRootDownloadSignal(signal: AbortSignal): AbortSignal {
  let current = signal;
  let parent: AbortSignal | undefined;

  while ((parent = signalParents.get(current))) {
    current = parent;
  }

  return current;
}

globalThis.addEventListener(EVENT_FILE_HANDLE_NOT_FOUND, (event) => {
  const detail = (event as CustomEvent<FileHandleNotFoundEventDetail>).detail;
  const signal = detail.signal;
  if (!signal) return;

  for (const scope of activeDownloadScopes) {
    if (!scope.controllers.has(signal)) continue;

    // 当前任务继续等待用户手动保存，停止同一批下载中的后续文件。
    for (const [taskSignal, controller] of scope.controllers) {
      if (taskSignal !== signal) {
        controller.abort(new CancelError());
      }
    }

    break;
  }
});

export type DownloaderHooks = {
  onProgress?: (progress: number, config: DownloadConfig) => void;
  onXhrLoaded?: (config: DownloadConfig) => void;
  beforeFileSave?: (
    blob: Blob,
    config: DownloadConfig,
    signal?: AbortSignal
  ) => Promise<Blob | void>;
  onFileSaved?: (config: DownloadConfig) => void;
  onError?: (err: Error, config: DownloadConfig) => void;
  onAbort?: (config: DownloadConfig) => void;
};

export type DownloadConfig = {
  taskId: string;
  useFileSystemAccessApi: boolean;
  src: string;
  path: string;
  timeout?: number;
  headers?: Record<string, string>;
  /**
   * @default 'uniquify'
   */
  filenameConflictAction?: FilenameConflictAction;
  /** 直接下载失败时改用的备用下载配置（例如动图 ZIP 失败后回退到逐帧下载）。 */
  fallback?: () => DownloadConfig | DownloadConfig[] | Promise<DownloadConfig | DownloadConfig[]>;
} & DownloaderHooks;

interface IDownloader {
  updateDirHandle: () => Promise<string>;
  download: (configs: DownloadConfig | DownloadConfig[], option?: DownloadOption) => Promise<void>;
}

class Downloader implements IDownloader {
  #DOWNLOAD_RETRY = 3;

  #downloadQueue = new TaskQueue({ concurrency: 5, interval: 1000, intervalCap: 4 });

  async updateDirHandle() {
    return (await selectRootDirHandle()).name;
  }

  async #xhr(config: DownloadConfig, signal?: AbortSignal): Promise<XhrResult> {
    if (signal?.aborted) return [signal.reason as Error, null];

    const { src, onProgress, timeout, taskId, headers } = config;

    const cachedBlob = getCachedBlob(src);
    if (cachedBlob) {
      logger.info('Use cached resource:', src);
      onProgress?.(100, config);
      return [null, cachedBlob];
    }

    // 预览正在请求同一资源时直接等待它完成，避免重复请求。
    const pendingBlob = getPendingBlob(src);
    if (pendingBlob) {
      try {
        const blob = await pendingBlob;
        if (signal?.aborted) return [signal.reason as Error, null];

        logger.info('Use resource from pending preview request:', src);
        onProgress?.(100, config);
        return [null, blob];
      } catch (error) {
        logger.warn('Pending preview request failed, retry with downloader:', error);
      }
    }

    return new Promise((resolve) => {
      const abortObj = GM_xmlhttpRequest({
        url: src,
        method: 'GET',
        responseType: 'blob',
        timeout,
        headers,

        ontimeout() {
          resolve([new TimoutError(`${taskId} | ${src}`), null]);
        },

        onerror(error) {
          let err;

          if (error.status === 429) {
            err = new RequestError(config.src, error.status);
          } else {
            err = new Error(`Download failed. ID: ${taskId}.`);
          }

          resolve([err, null]);
        },

        onprogress(res) {
          if (res.loaded > 0 && res.total > 0) {
            const progress = Math.floor((res.loaded / res.total) * 100);
            onProgress?.(progress, config);
          }
        },

        onload(res) {
          const { status, statusText, finalUrl } = res;

          if (status < 200 || status > 299) {
            resolve([new RequestError(statusText + ' ' + finalUrl, status), null]);
            return;
          }

          resolve([null, res.response]);
        }
      });

      signal?.addEventListener(
        'abort',
        () => {
          abortObj.abort();
          resolve([signal.reason as Error, null]);
        },
        { once: true }
      );
    });
  }

  async #dispatchDownload(
    config: DownloadConfig,
    priority: number = 0,
    signal?: AbortSignal
  ): Promise<void> {
    try {
      const { src, taskId, path, useFileSystemAccessApi, filenameConflictAction } = config;

      const result = await this.#downloadQueue.add(
        async ({ signal }) => {
          signal?.throwIfAborted();

          logger.info('Download start:', src);

          let result: Blob;
          let retryCount = 0;

          do {
            const xhrResult = await this.#xhr(config, signal);

            signal?.throwIfAborted();

            if (xhrResult[0] === null) {
              result = xhrResult[1];
              break;
            } else {
              const err = xhrResult[0];
              if (!(err instanceof TimoutError) || ++retryCount > this.#DOWNLOAD_RETRY) {
                throw err;
              } else {
                logger.error(`Download will be retried. Count: ${retryCount}.`, err);
              }
            }
          } while (retryCount <= this.#DOWNLOAD_RETRY);

          return result!;
        },
        { signal, priority }
      );

      // result won't be void because we does not set `options.timeout`;
      if (!result) throw new TimoutError(`${taskId} | ${src}`);

      logger.info('Xhr complete:', src);

      config.onXhrLoaded?.(config);

      const saveFile = fileSaveAdapters.getAdapter(useFileSystemAccessApi, filenameConflictAction);

      // 存在beforeFileSave函数时，返回该函数的返回值。
      // 若无返回值，则不保存文件。
      // 不存在beforeFileSave函数时，直接保存result。
      if (typeof config.beforeFileSave === 'function') {
        const modifiedResult = await config.beforeFileSave(result, config);

        signal?.throwIfAborted();

        if (!modifiedResult) return;

        await saveFile(modifiedResult, path, signal);
      } else {
        await saveFile(result, path, signal);
      }

      config.onFileSaved?.(config);

      logger.info('Download complete:', path);
    } catch (error) {
      if (error instanceof CancelError) {
        config.onAbort?.(config);
        throw error;
      }

      if (config.fallback && !signal?.aborted) {
        logger.warn('Download failed, trying fallback config:', error);

        try {
          const fallback = await config.fallback();
          await this.download(fallback, { signal, priority });
          return;
        } catch (fallbackError) {
          config.onError?.(fallbackError as Error, config);
          throw fallbackError;
        }
      }

      config.onError?.(error as Error, config);
      throw error;
    }
  }

  async download(configs: DownloadConfig | DownloadConfig[], option: DownloadOption = {}) {
    const { signal, priority } = option;

    signal?.throwIfAborted();

    logger.info('Downloader add:', configs);

    if (!Array.isArray(configs)) configs = [configs];
    if (configs.length < 1) return;

    const scope: DownloadScope = { controllers: new Map() };
    activeDownloadScopes.add(scope);

    const onParentAbort = () => {
      for (const controller of scope.controllers.values()) {
        controller.abort(signal.reason);
      }
    };

    if (signal) {
      if (signal.aborted) {
        onParentAbort();
      } else {
        signal.addEventListener('abort', onParentAbort, { once: true });
      }
    }

    try {
      const downloads = configs.map((config) => {
        const controller = new AbortController();
        const taskSignal = controller.signal;

        if (signal) {
          signalParents.set(taskSignal, signal);
          if (signal.aborted) controller.abort(signal.reason);
        }

        scope.controllers.set(taskSignal, controller);

        return this.#dispatchDownload(config, priority, taskSignal).finally(() => {
          scope.controllers.delete(taskSignal);
        });
      });

      const downloadResult = await Promise.allSettled(downloads);

      for (const result of downloadResult) {
        if (result.status === 'rejected') throw result.reason;
      }
    } finally {
      signal?.removeEventListener('abort', onParentAbort);
      activeDownloadScopes.delete(scope);
    }
  }
}

export const downloader = new Downloader();

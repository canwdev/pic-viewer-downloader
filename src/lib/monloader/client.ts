import { GM_xmlhttpRequest } from '$';
import { normalizeMonloaderBaseUrl, type MonloaderSettingState } from '@/lib/store/monloaderSetting';

export class MonloaderError extends Error {
  status?: number;
  code?: string;

  constructor(message: string, options?: { status?: number; code?: string }) {
    super(message);
    this.name = 'MonloaderError';
    this.status = options?.status;
    this.code = options?.code;
  }
}

export type MonloaderGallery = {
  name: string;
  images?: number;
  tags?: number;
  active?: boolean;
};

export type MonloaderHealth = {
  app?: string;
  status?: string;
  version?: string;
  gallery_dl_version?: string;
  api?: number;
  min_peer_api?: number;
};

export type MonloaderConnection = Pick<MonloaderSettingState, 'baseUrl' | 'token'>;

function request<T>(
  connection: MonloaderConnection,
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string>; timeout?: number } = {},
  signal?: AbortSignal
): Promise<T> {
  const baseUrl = normalizeMonloaderBaseUrl(connection.baseUrl);
  if (!baseUrl) {
    return Promise.reject(new MonloaderError('请先填写 monloader 服务地址'));
  }

  if (signal?.aborted) {
    return Promise.reject(signal.reason ?? new Error('用户已取消。'));
  }

  const token = connection.token.trim();
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (token) headers.Authorization = `Bearer ${token}`;

  let body: BodyInit | undefined;
  if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(init.body);
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      fn();
    };

    const abortObj = GM_xmlhttpRequest({
      url: baseUrl + path,
      method: init.method ?? 'GET',
      headers,
      data: body,
      timeout: init.timeout ?? 20000,
      responseType: 'text',
      onload(res) {
        finish(() => {
          let data: any;
          try {
            data = res.responseText ? JSON.parse(res.responseText) : undefined;
          } catch {
            data = undefined;
          }

          if (res.status >= 200 && res.status < 300) {
            resolve(data as T);
            return;
          }

          reject(toMonloaderError(res.status, data));
        });
      },
      onerror() {
        finish(() => {
          reject(new MonloaderError(`无法连接 monloader（${baseUrl}），请检查服务地址和局域网访问`));
        });
      },
      ontimeout() {
        finish(() => {
          reject(new MonloaderError(`连接 monloader 超时（${baseUrl}）`));
        });
      }
    });

    const onAbort = () => {
      abortObj.abort();
      finish(() => reject(signal?.reason ?? new Error('用户已取消。')));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function toMonloaderError(status: number, data?: { error?: string; code?: string }): MonloaderError {
  const code = data?.code;
  let message = data?.error || `monloader 返回 HTTP ${status}`;

  if (code === 'api_disabled') {
    message = 'monloader API 尚未启用，请先在 monloader 的 Settings → Authentication 中创建 API 令牌';
  } else if (status === 401) {
    message = 'monloader API 令牌无效';
  } else if (code === 'insufficient_scope') {
    message = 'monloader API 令牌权限不足，需要 read 和 write 权限';
  } else if (code === 'monbooru_unconfigured' || code === 'monbooru_paused') {
    message = 'monloader 尚未连接 monbooru，请先完成 monbooru 配对';
  }

  return new MonloaderError(message, { status, code });
}

export async function testMonloaderConnection(
  connection: MonloaderConnection,
  signal?: AbortSignal
): Promise<{ health: MonloaderHealth; galleries: MonloaderGallery[] }> {
  if (!normalizeMonloaderBaseUrl(connection.baseUrl)) {
    throw new MonloaderError('请先填写 monloader 服务地址');
  }

  const health = await request<MonloaderHealth>(connection, '/health', {}, signal);

  if (!connection.token.trim()) {
    throw new MonloaderError('请填写 monloader API 令牌（可在 monloader 的 Settings → Authentication 中创建）');
  }

  const result = await request<{ galleries?: MonloaderGallery[] }>(
    connection,
    '/api/v1/galleries',
    {},
    signal
  );

  return {
    health,
    galleries: Array.isArray(result?.galleries) ? result.galleries : []
  };
}

export async function enqueueUrl(
  connection: MonloaderConnection,
  url: string,
  options: {
    gallery?: string;
    folder?: string;
    via?: string;
    maxItems?: number;
  },
  signal?: AbortSignal
): Promise<{ job_id: number }> {
  const payload: Record<string, unknown> = { url };
  const cleanOptions: Record<string, string | number> = {};

  const gallery = options.gallery?.trim();
  if (gallery) cleanOptions.gallery = gallery;

  const folder = options.folder?.trim();
  if (folder) cleanOptions.folder = folder;

  if (options.via) cleanOptions.via = options.via;

  if (options.maxItems && options.maxItems > 0) {
    cleanOptions.max_items = Math.floor(options.maxItems);
  }

  if (Object.keys(cleanOptions).length) {
    payload.options = cleanOptions;
  }

  return request<{ job_id: number }>(
    connection,
    '/api/v1/queue',
    { method: 'POST', body: payload },
    signal
  );
}

import { GM_xmlhttpRequest } from '$';
import { normalizeMonbooruBaseUrl } from '@/lib/store/monloaderSetting';

export class MonbooruError extends Error {
  status?: number;
  code?: string;

  constructor(message: string, options?: { status?: number; code?: string }) {
    super(message);
    this.name = 'MonbooruError';
    this.status = options?.status;
    this.code = options?.code;
  }
}

export type MonbooruGallery = {
  name: string;
  images?: number;
  tags?: number;
  active?: boolean;
};

export type MonbooruHealth = {
  app?: string;
  status?: string;
  version?: string;
  api?: number;
  min_peer_api?: number;
};

export type MonbooruConnection = {
  baseUrl: string;
  token: string;
};

export type MonbooruUploadOptions = {
  blob: Blob;
  filename: string;
  gallery?: string;
  folder?: string;
  tags?: string[];
  source?: string;
  postId?: string;
  url?: string;
  via?: string;
  commentary?: string;
  autotag?: boolean;
};

type RequestOptions = {
  method?: string;
  headers?: Record<string, string>;
  data?: BodyInit;
  timeout?: number;
};

function requestRaw<T>(
  connection: MonbooruConnection,
  path: string,
  init: RequestOptions = {},
  signal?: AbortSignal
): Promise<{ data: T; status: number }> {
  const baseUrl = normalizeMonbooruBaseUrl(connection.baseUrl);
  if (!baseUrl) {
    return Promise.reject(new MonbooruError('请先填写 monbooru 服务地址'));
  }

  if (signal?.aborted) {
    return Promise.reject(signal.reason ?? new Error('用户已取消。'));
  }

  const token = connection.token.trim();
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (token) headers.Authorization = `Bearer ${token}`;

  return new Promise((resolve, reject) => {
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
      data: init.data,
      timeout: init.timeout ?? 30000,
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
            resolve({ data: data as T, status: res.status });
            return;
          }

          reject(toMonbooruError(res.status, data));
        });
      },
      onerror() {
        finish(() => {
          reject(new MonbooruError(`无法连接 monbooru（${baseUrl}），请检查服务地址和局域网访问`));
        });
      },
      ontimeout() {
        finish(() => {
          reject(new MonbooruError(`连接 monbooru 超时（${baseUrl}）`));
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

async function request<T>(
  connection: MonbooruConnection,
  path: string,
  init: RequestOptions = {},
  signal?: AbortSignal
): Promise<T> {
  return (await requestRaw<T>(connection, path, init, signal)).data;
}

function toMonbooruError(status: number, data?: { error?: string; code?: string }): MonbooruError {
  const code = data?.code;
  let message = data?.error || `monbooru 返回 HTTP ${status}`;

  if (code === 'api_disabled') {
    message = 'monbooru API 尚未启用，请先在 monbooru 的 Settings → Authentication 创建 API 令牌';
  } else if (status === 401) {
    message = 'monbooru API 令牌无效';
  } else if (code === 'insufficient_scope') {
    message = 'monbooru API 令牌权限不足，需要 read 和 write 权限';
  } else if (code === 'setup_required') {
    message = 'monbooru 尚未完成首次设置';
  } else if (code === 'file_too_large') {
    message = '文件超过 monbooru 图库大小上限';
  } else if (code === 'unsupported_type') {
    message = 'monbooru 无法解码该文件类型';
  }

  return new MonbooruError(message, { status, code });
}

export async function testMonbooruConnection(
  connection: MonbooruConnection,
  signal?: AbortSignal
): Promise<{ health: MonbooruHealth; galleries: MonbooruGallery[] }> {
  if (!normalizeMonbooruBaseUrl(connection.baseUrl)) {
    throw new MonbooruError('请先填写 monbooru 服务地址');
  }

  const health = await request<MonbooruHealth>(connection, '/health', {}, signal);

  if (!connection.token.trim()) {
    throw new MonbooruError('请填写 monbooru API 令牌（需要 read 和 write 权限）');
  }

  const result = await request<MonbooruGallery[] | { galleries?: MonbooruGallery[] }>(
    connection,
    '/api/v1/galleries',
    {},
    signal
  );

  const galleries = Array.isArray(result)
    ? result
    : Array.isArray(result?.galleries)
      ? result.galleries
      : [];

  return { health, galleries };
}

export async function uploadMonbooruImage(
  connection: MonbooruConnection,
  options: MonbooruUploadOptions,
  signal?: AbortSignal
): Promise<{ duplicate: boolean; imageId?: number; data: any }> {
  const form = new FormData();
  form.append('file', options.blob, options.filename);

  if (options.tags?.length) {
    form.append('tags', JSON.stringify(options.tags));
  }
  if (options.folder?.trim()) {
    form.append('folder', options.folder.trim());
  }
  if (options.source?.trim()) {
    form.append('source', options.source.trim());
  }
  if (options.postId?.trim()) {
    form.append('post_id', options.postId.trim());
  }
  if (options.url?.trim()) {
    form.append('url', options.url.trim());
  }
  if (options.via?.trim()) {
    form.append('via', options.via.trim());
  }
  if (options.commentary?.trim()) {
    form.append('commentary', options.commentary.trim().slice(0, 10000));
  }
  if (options.autotag) {
    form.append('autotag', 'true');
  }

  const query = options.gallery?.trim()
    ? `?gallery=${encodeURIComponent(options.gallery.trim())}`
    : '';
  const { data, status } = await requestRaw<any>(
    connection,
    `/api/v1/images${query}`,
    {
      method: 'POST',
      data: form,
      timeout: 120000
    },
    signal
  );

  const image = data?.image ?? data;
  return {
    duplicate: status === 200,
    imageId: typeof image?.id === 'number' ? image.id : undefined,
    data
  };
}

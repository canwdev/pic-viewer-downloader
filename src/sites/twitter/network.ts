import { unsafeWindow } from '$';
import { logger } from '@/lib/logger';
import { captureTweetsFromJson } from './capture';

const TWITTER_HOSTNAMES = ['twitter.com', 'x.com', 'mobile.x.com', 'mobile.twitter.com'];
const pageWindow = (unsafeWindow ?? window) as Window & typeof globalThis;

let installed = false;

export function isTwitterHost(hostname: string): boolean {
  return TWITTER_HOSTNAMES.includes(hostname);
}

function captureResponseText(text: string): void {
  if (!text) return;
  if (!text.includes('media_url_https') && !text.includes('media_entities2')) return;
  try {
    captureTweetsFromJson(JSON.parse(text));
  } catch {
    // ignore non-JSON or partial responses
  }
}

function isGraphQLUrl(url: string): boolean {
  return url.includes('/graphql/');
}

function installFetchHook(): void {
  const originalFetch = pageWindow.fetch;
  if (typeof originalFetch !== 'function') return;

  pageWindow.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
    const url =
      typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
    const promise = originalFetch.call(this, input, init);

    if (isGraphQLUrl(url)) {
      promise
        .then((response) => {
          if (!response || !response.ok) return;
          response
            .clone()
            .text()
            .then(captureResponseText)
            .catch(() => {});
        })
        .catch(() => {});
    }

    return promise;
  } as typeof pageWindow.fetch;
}

function installXhrHook(): void {
  const xhrProto = pageWindow.XMLHttpRequest?.prototype;
  if (!xhrProto?.open) return;

  const originalOpen = xhrProto.open;
  xhrProto.open = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest['open']>) {
    const url = String(args[1] ?? '');
    if (isGraphQLUrl(url)) {
      this.addEventListener(
        'load',
        () => {
          try {
            captureResponseText(this.responseText);
          } catch {
            // ignore unreadable responses
          }
        },
        { once: true }
      );
    }
    return originalOpen.apply(this, args as never);
  } as typeof xhrProto.open;
}

type SsrResult = { kind: 0; value: string } | { kind: 1; error: unknown };

type SsrMessage =
  | { kind: 0; requestId: number; key: string; name: string }
  | { kind: 1; requestId: number; key: string; result: SsrResult };

function isSsrMessage(value: unknown): value is SsrMessage {
  return typeof value === 'object' && value !== null && 'kind' in value && 'requestId' in value;
}

function installSsrHook(): void {
  const globalObject = pageWindow as Window & { $R?: Record<string, any> };
  const names = new Map<number, string>();

  const onMessage = (msg: unknown) => {
    if (!isSsrMessage(msg)) return;
    if (msg.kind === 0) {
      names.set(msg.requestId, msg.name);
      return;
    }

    const name = names.get(msg.requestId);
    if (!name || msg.result.kind !== 0) return;
    captureResponseText(msg.result.value);
  };

  try {
    const root = (globalObject.$R ??= {});
    const previousDescriptor = Object.getOwnPropertyDescriptor(root, 'tsr');
    const previousGetter = previousDescriptor?.get;
    const previousSetter = previousDescriptor?.set;
    let fallbackRefs: unknown = root.tsr;

    const wrap = (value: unknown) => {
      if (!Array.isArray(value)) return value;
      return new Proxy(value, {
        set(target, key, item) {
          try {
            onMessage(item);
          } catch (error) {
            logger.warn('Failed to read Twitter SSR data', error);
          }
          return Reflect.set(target, key, item);
        }
      });
    };

    Object.defineProperty(root, 'tsr', {
      configurable: true,
      enumerable: previousDescriptor?.enumerable ?? true,
      get: () => (previousGetter ? previousGetter.call(root) : fallbackRefs),
      set: (value: unknown) => {
        const wrapped = wrap(value);
        if (previousSetter) {
          previousSetter.call(root, wrapped);
        } else {
          fallbackRefs = wrapped;
        }
      }
    });
  } catch (error) {
    logger.warn('Failed to install Twitter SSR hook', error);
  }
}

export function installTwitterNetworkHook(): void {
  if (installed) return;
  installed = true;

  try {
    installFetchHook();
  } catch (error) {
    logger.warn('Failed to hook Twitter fetch', error);
  }

  try {
    installXhrHook();
  } catch (error) {
    logger.warn('Failed to hook Twitter XHR', error);
  }

  try {
    installSsrHook();
  } catch (error) {
    logger.warn('Failed to hook Twitter SSR data', error);
  }
}

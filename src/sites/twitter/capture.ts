import type { MediaMeta } from '@/sites/base/parser';

export interface TwitterMedia {
  url: string;
  ext: string;
  type: string;
}

export interface TwitterTweetMeta extends MediaMeta<string[]> {
  source: 'twitter';
  userId: string;
  text: string;
  tweetUrl: string;
  media: TwitterMedia[];
  screenName: string;
  quotedTweetId?: string;
}

const tweetStore = new Map<string, TwitterTweetMeta>();
const captureListeners = new Set<() => void>();

export function getTweetMeta(id: string): TwitterTweetMeta | undefined {
  return tweetStore.get(id);
}

export function onTweetCapture(callback: () => void): () => void {
  captureListeners.add(callback);
  return () => captureListeners.delete(callback);
}

export function formatTwitterImage(imgUrl: string, name = 'orig'): string {
  try {
    const url = new URL(imgUrl);
    if (url.hostname === 'pbs.twimg.com' && url.pathname.startsWith('/media/')) {
      let ext = url.searchParams.get('format');
      const extMatch = url.pathname.match(/\.(\w+)$/);
      if (!ext && extMatch) ext = extMatch[1];
      if (ext) {
        url.search = `?format=${ext}&name=${name}`;
      } else {
        url.searchParams.set('name', name);
      }
      return url.toString();
    }
  } catch {
    // fall through
  }

  const match = imgUrl.match(/^(https?:\/\/pbs\.twimg\.com\/media\/.+)\.(\w+)(?:\?.*)?$/);
  if (!match) return imgUrl;
  return `${match[1]}?format=${match[2]}&name=${name}`;
}

export function getFileExtensionFromUrl(url: string): string {
  const match = /format=(\w+)|\.(\w+)$|\.(\w+)\?.+$/.exec(url);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? 'jpg';
}

function getBestVideoUrl(media: Record<string, any>): string | undefined {
  const variants: Record<string, any>[] = Array.isArray(media.video_info?.variants)
    ? media.video_info.variants
    : [];
  let best: Record<string, any> | undefined;
  for (const variant of variants) {
    if (typeof variant?.url !== 'string') continue;
    if (variant.content_type !== 'video/mp4') continue;
    if (!best || (variant.bitrate ?? 0) > (best.bitrate ?? 0)) {
      best = variant;
    }
  }
  return best?.url;
}

function extractMedia(raw: Record<string, any>): TwitterMedia | null {
  const type = typeof raw.type === 'string' ? raw.type : 'photo';
  if (type === 'video' || type === 'animated_gif') {
    const url = getBestVideoUrl(raw);
    if (!url) return null;
    return { url, ext: getFileExtensionFromUrl(url), type };
  }

  const mediaUrl = raw.media_url_https ?? raw.media_url;
  if (typeof mediaUrl !== 'string' || !mediaUrl) return null;
  const url = formatTwitterImage(mediaUrl, 'orig');
  return { url, ext: getFileExtensionFromUrl(url), type };
}

function getMediaList(tweet: Record<string, any>): Record<string, any>[] {
  if (tweet.details && Array.isArray(tweet.media_entities2)) {
    return tweet.media_entities2;
  }
  const legacy = tweet.legacy;
  if (Array.isArray(legacy?.extended_entities?.media)) {
    return legacy.extended_entities.media;
  }
  if (Array.isArray(legacy?.entities?.media)) {
    return legacy.entities.media;
  }
  if (Array.isArray(tweet.media_entities2)) {
    return tweet.media_entities2;
  }
  return [];
}

function getCreatedAt(tweet: Record<string, any>): string {
  const createdMs = tweet.details?.created_at_ms;
  if (typeof createdMs === 'number' && Number.isFinite(createdMs)) {
    return new Date(createdMs).toISOString();
  }

  const createdAt = tweet.legacy?.created_at;
  if (typeof createdAt === 'string' && createdAt) {
    const date = new Date(createdAt);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }

  if (typeof tweet.rest_id === 'string' && /^\d+$/.test(tweet.rest_id)) {
    try {
      const timestamp = Number(BigInt(tweet.rest_id) >> 22n) + 1288834974657;
      return new Date(timestamp).toISOString();
    } catch {
      // ignore
    }
  }

  return '';
}

function getTags(tweet: Record<string, any>, text: string): string[] {
  const tags = new Set<string>();
  const hashtags =
    tweet.legacy?.entities?.hashtags ??
    tweet.entities?.hashtags ??
    tweet.details?.entities?.hashtags;

  if (Array.isArray(hashtags)) {
    for (const item of hashtags) {
      if (typeof item?.text === 'string' && item.text.trim()) {
        tags.add(item.text.trim());
      }
    }
  }

  if (!tags.size) {
    for (const match of text.matchAll(/#([^\s#]+)/g)) {
      if (match[1]) tags.add(match[1]);
    }
  }

  return Array.from(tags);
}

function unwrapTweetUnion(value: any): Record<string, any> | null {
  if (!value || typeof value !== 'object') return null;
  return value.__typename === 'TweetWithVisibilityResults' && value.tweet ? value.tweet : value;
}

function getQuotedTweetId(tweet: Record<string, any>): string | undefined {
  const quoted =
    tweet.quoted_status_result?.result ??
    tweet.quoted_tweet_results?.result ??
    tweet.legacy?.quoted_status_result?.result;
  const unwrapped = unwrapTweetUnion(quoted);
  return typeof unwrapped?.rest_id === 'string' ? unwrapped.rest_id : undefined;
}

export function parseTweetObject(tweet: Record<string, any>): TwitterTweetMeta | null {
  if (typeof tweet?.rest_id !== 'string' || !tweet.rest_id) return null;
  if (!tweet.legacy && !tweet.details) return null;

  const rawMedia = getMediaList(tweet);
  const media: TwitterMedia[] = [];
  const seenUrl = new Set<string>();
  for (const item of rawMedia) {
    if (!item || typeof item !== 'object') continue;
    const parsed = extractMedia(item);
    if (!parsed || seenUrl.has(parsed.url)) continue;
    seenUrl.add(parsed.url);
    media.push(parsed);
  }
  const quotedTweetId = getQuotedTweetId(tweet);
  if (!media.length && !quotedTweetId) return null;

  const user = tweet.core?.user_results?.result ?? tweet.legacy?.user_results?.result;
  const screenName =
    user?.core?.screen_name ??
    user?.legacy?.screen_name ??
    user?.screen_name ??
    'twitter';
  const userId = String(user?.rest_id ?? user?.id_str ?? user?.id ?? '');
  const text = String(
    tweet.note_tweet?.note_tweet_results?.result?.text ??
      tweet.details?.full_text ??
      tweet.legacy?.full_text ??
      tweet.legacy?.text ??
      ''
  );
  const title = text
    .trim()
    .split(/\r?\n/)[0]
    .slice(0, 80) || screenName;

  return {
    id: tweet.rest_id,
    src: media.map((item) => item.url),
    extendName: media.map((item) => item.ext),
    artist: screenName,
    title,
    tags: getTags(tweet, text),
    createDate: getCreatedAt(tweet),
    source: 'twitter',
    userId,
    text,
    tweetUrl: `https://x.com/${screenName}/status/${tweet.rest_id}`,
    media,
    screenName,
    quotedTweetId
  };
}

export function captureTweetsFromJson(json: unknown): void {
  const found = new Map<string, TwitterTweetMeta>();
  const seen = new WeakSet<object>();

  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (seen.has(node)) return;
    seen.add(node);

    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }

    const record = node as Record<string, any>;
    if (typeof record.rest_id === 'string') {
      const meta = parseTweetObject(record);
      if (meta) found.set(meta.id, meta);
    }

    for (const value of Object.values(record)) visit(value);
  };

  visit(json);
  if (!found.size) return;

  let changed = false;
  for (const [id, meta] of found) {
    const existing = tweetStore.get(id);
    if (!existing || meta.media.length >= existing.media.length) {
      tweetStore.set(id, meta);
      changed = true;
    }
  }

  if (changed) {
    for (const listener of captureListeners) {
      try {
        listener();
      } catch {
        // ignore listener errors
      }
    }
  }
}

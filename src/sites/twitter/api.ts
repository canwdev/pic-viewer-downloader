import { unsafeWindow } from '$';
import { captureTweetsFromJson, getTweetMeta, type TwitterTweetMeta } from './capture';

const BEARER_TOKEN =
  'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
const TWEET_RESULT_QUERY_ID = '2ICDjqPd81tulZcYrtpTuQ';
const pageWindow = (unsafeWindow ?? window) as Window & typeof globalThis;

function getCookies(): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of document.cookie.split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    cookies[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return cookies;
}

export async function fetchTweetMetaFallback(tweetId: string): Promise<TwitterTweetMeta | undefined> {
  if (!/^\d+$/.test(tweetId)) return undefined;

  const cookies = getCookies();
  const variables = {
    tweetId,
    with_rux_injections: false,
    includePromotedContent: true,
    withCommunity: true,
    withQuickPromoteEligibilityTweetFields: true,
    withBirdwatchNotes: true,
    withVoice: true,
    withV2Timeline: true
  };
  const features = {
    articles_preview_enabled: true,
    c9s_tweet_anatomy_moderator_badge_enabled: true,
    communities_web_enable_tweet_community_results_fetch: false,
    creator_subscriptions_quote_tweet_preview_enabled: false,
    creator_subscriptions_tweet_preview_api_enabled: false,
    freedom_of_speech_not_reach_fetch_enabled: true,
    graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
    longform_notetweets_consumption_enabled: false,
    longform_notetweets_inline_media_enabled: true,
    longform_notetweets_rich_text_read_enabled: false,
    premium_content_api_read_enabled: false,
    profile_label_improvements_pcf_label_in_post_enabled: true,
    responsive_web_edit_tweet_api_enabled: false,
    responsive_web_enhance_cards_enabled: false,
    responsive_web_graphql_exclude_directive_enabled: false,
    responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
    responsive_web_graphql_timeline_navigation_enabled: false,
    responsive_web_grok_analysis_button_from_backend: false,
    responsive_web_grok_analyze_button_fetch_trends_enabled: false,
    responsive_web_grok_analyze_post_followups_enabled: false,
    responsive_web_grok_image_annotation_enabled: false,
    responsive_web_grok_share_attachment_enabled: false,
    responsive_web_grok_show_grok_translated_post: false,
    responsive_web_jetfuel_frame: false,
    responsive_web_media_download_video_enabled: false,
    responsive_web_twitter_article_tweet_consumption_enabled: true,
    rweb_tipjar_consumption_enabled: true,
    rweb_video_screen_enabled: false,
    standardized_nudges_misinfo: true,
    tweet_awards_web_tipping_enabled: false,
    tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
    tweetypie_unmention_optimization_enabled: false,
    verified_phone_label_enabled: false,
    view_counts_everywhere_api_enabled: true
  };

  const url = `https://${location.hostname}/i/api/graphql/${TWEET_RESULT_QUERY_ID}/TweetResultByRestId?variables=${encodeURIComponent(
    JSON.stringify(variables)
  )}&features=${encodeURIComponent(JSON.stringify(features))}`;

  const headers: Record<string, string> = {
    authorization: `Bearer ${BEARER_TOKEN}`,
    'x-twitter-active-user': 'yes',
    'x-twitter-client-language': cookies.lang ?? 'en'
  };
  if (cookies.ct0) headers['x-csrf-token'] = cookies.ct0;
  if (cookies.ct0 && cookies.ct0.length === 32 && cookies.gt) {
    headers['x-guest-token'] = cookies.gt;
  }

  try {
    const response = await pageWindow.fetch(url, { headers, credentials: 'include' });
    if (!response.ok) return undefined;
    const json = await response.json();
    captureTweetsFromJson(json);
    return getTweetMeta(tweetId);
  } catch {
    return undefined;
  }
}

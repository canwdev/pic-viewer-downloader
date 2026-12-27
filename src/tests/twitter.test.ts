import { expect, test, describe } from 'vitest';
import {
  captureTweetsFromJson,
  formatTwitterImage,
  getFileExtensionFromUrl,
  getTweetMeta,
  parseTweetObject
} from '@/sites/twitter/capture';
import { renderFolderTemplate } from '@/sites/base/folderTemplate';

const tweetFixture = {
  __typename: 'Tweet',
  rest_id: '1855555555555555555',
  core: {
    user_results: {
      result: {
        rest_id: '42',
        core: { screen_name: 'alice', name: 'Alice' }
      }
    }
  },
  legacy: {
    full_text: 'sample tweet #art #photo',
    created_at: 'Sun Nov 10 12:00:00 +0000 2024',
    extended_entities: {
      media: [
        {
          type: 'photo',
          media_url_https: 'https://pbs.twimg.com/media/ABC.jpg'
        },
        {
          type: 'video',
          media_url_https: 'https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/thumb.jpg',
          video_info: {
            variants: [
              { content_type: 'video/mp4', bitrate: 100, url: 'https://video.twimg.com/low.mp4' },
              { content_type: 'application/x-mpegURL', bitrate: 999, url: 'https://video.twimg.com/hls.m3u8' },
              { content_type: 'video/mp4', bitrate: 200, url: 'https://video.twimg.com/high.mp4?tag=1' }
            ]
          }
        }
      ]
    }
  }
};

describe('Twitter media capture', () => {
  test('extracts meta and original media urls', () => {
    const meta = parseTweetObject(tweetFixture);
    expect(meta).not.toBeNull();
    expect(meta!.id).toBe('1855555555555555555');
    expect(meta!.artist).toBe('alice');
    expect(meta!.userId).toBe('42');
    expect(meta!.src).toEqual([
      'https://pbs.twimg.com/media/ABC.jpg?format=jpg&name=orig',
      'https://video.twimg.com/high.mp4?tag=1'
    ]);
    expect(meta!.extendName).toEqual(['jpg', 'mp4']);
    expect(meta!.tags).toEqual(['art', 'photo']);
    expect(meta!.title).toBe('sample tweet #art #photo');
  });

  test('captures from graphql json', () => {
    captureTweetsFromJson({ data: { tweetResult: { result: tweetFixture } } });
    const meta = getTweetMeta('1855555555555555555');
    expect(meta?.media).toHaveLength(2);
    expect(meta?.tweetUrl).toBe('https://x.com/alice/status/1855555555555555555');
  });

  test('captures quoted tweet relation', () => {
    const quotedTweet = {
      __typename: 'Tweet',
      rest_id: '301',
      core: {
        user_results: { result: { rest_id: '43', core: { screen_name: 'bob', name: 'Bob' } } }
      },
      legacy: {
        full_text: 'quoted tweet',
        created_at: 'Sun Nov 10 12:05:00 +0000 2024',
        extended_entities: {
          media: [{ type: 'photo', media_url_https: 'https://pbs.twimg.com/media/Quoted.png' }]
        }
      }
    };
    const mainTweet = {
      __typename: 'Tweet',
      rest_id: '300',
      core: {
        user_results: { result: { rest_id: '42', core: { screen_name: 'alice', name: 'Alice' } } }
      },
      legacy: { full_text: 'main tweet with quote', created_at: 'Sun Nov 10 12:00:00 +0000 2024' },
      quoted_status_result: { result: quotedTweet }
    };

    captureTweetsFromJson({ data: { tweet_results: { result: mainTweet } } });
    const main = getTweetMeta('300');
    expect(main?.media).toHaveLength(0);
    expect(main?.quotedTweetId).toBe('301');
    expect(getTweetMeta('301')?.src).toEqual([
      'https://pbs.twimg.com/media/Quoted.png?format=png&name=orig'
    ]);
  });

  test('formats image url and extension', () => {
    expect(
      formatTwitterImage('https://pbs.twimg.com/media/Foo?format=png&name=small', 'orig')
    ).toBe('https://pbs.twimg.com/media/Foo?format=png&name=orig');
    expect(getFileExtensionFromUrl('https://pbs.twimg.com/media/Foo.jpg')).toBe('jpg');
    expect(getFileExtensionFromUrl('https://video.twimg.com/video.mp4?tag=1')).toBe('mp4');
  });

  test('renders folder template', () => {
    const folder = renderFolderTemplate('{platform}/{artist}/{id}-{date(YYYY)}', {
      id: '123',
      platform: 'twitter',
      artist: 'alice',
      artistID: '42',
      title: 'title',
      tags: ['a', 'b'],
      date: '2024-11-10T12:00:00.000Z'
    });
    expect(folder).toBe('twitter/alice/123-2024');
  });
});

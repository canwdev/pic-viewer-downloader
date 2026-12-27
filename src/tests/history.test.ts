import { expect, test, describe } from 'vitest';
import { getHistoryKey, getHistorySite, historyDb } from '@/lib/db';

describe('multi-site history', () => {
  test('history keys are namespaced by site', () => {
    expect(getHistoryKey('pixiv', 123)).toBe('pixiv:123');
    expect(getHistoryKey('twitter', '123')).toBe('twitter:123');
    expect(getHistorySite({})).toBe('pixiv');
    expect(getHistorySite({ site: 'twitter' })).toBe('twitter');
  });

  test('stores the same id under different sites', async () => {
    await historyDb.clear();
    await historyDb.add({ site: 'pixiv', pid: 123, title: 'pixiv work' });
    await historyDb.add({ site: 'twitter', pid: 123, title: 'twitter tweet' });

    expect(await historyDb.has(123)).toBe(true);
    expect(await historyDb.has(123, undefined, 'twitter')).toBe(true);
    const all = await historyDb.getAll();
    expect(all).toHaveLength(2);
    expect(all.map((item) => item.site).sort()).toEqual(['pixiv', 'twitter']);
  });

  test('supports partial pages per site', async () => {
    await historyDb.clear();
    await historyDb.add({ site: 'twitter', pid: '999', page: 1 });
    expect(await historyDb.has('999', 1, 'twitter')).toBe(true);
    expect(await historyDb.has('999', 2, 'twitter')).toBe(false);
    expect(await historyDb.has('999')).toBe(false);

    await historyDb.add({ site: 'twitter', pid: '999' });
    expect(await historyDb.has('999', 2, 'twitter')).toBe(true);
  });

  test('clears history for a single site only', async () => {
    await historyDb.clear();
    await historyDb.add({ site: 'pixiv', pid: 1, title: 'pixiv work' });
    await historyDb.add({ site: 'twitter', pid: '1', title: 'tweet' });

    await historyDb.clearSite('pixiv');

    expect(await historyDb.has(1)).toBe(false);
    expect(await historyDb.has('1', undefined, 'twitter')).toBe(true);
    const all = await historyDb.getAll();
    expect(all).toHaveLength(1);
    expect(all[0].site).toBe('twitter');
  });

  test('imports all items into the target site when specified', async () => {
    await historyDb.clear();
    await historyDb.import(
      [
        { site: 'twitter', pid: '77', title: 'tweet' },
        { pid: 88, title: 'legacy' }
      ],
      'pixiv'
    );

    const all = await historyDb.getAll();
    expect(all.map((item) => [item.site, String(item.pid)]).sort()).toEqual([
      ['pixiv', '77'],
      ['pixiv', '88']
    ]);
    expect(await historyDb.has('77', undefined, 'twitter')).toBe(false);
    expect(await historyDb.has('77', undefined, 'pixiv')).toBe(true);
  });

  test('imports items without site as pixiv and keeps explicit sites', async () => {
    await historyDb.clear();
    await historyDb.import([
      { pid: 456, title: 'legacy' },
      { site: 'twitter', pid: '456', title: 'tweet' }
    ]);
    const all = await historyDb.getAll();
    expect(all).toHaveLength(2);
    expect(all.find((item) => item.site === 'pixiv')?.pid).toBe(456);
    expect(all.find((item) => item.site === 'twitter')?.pid).toBe('456');
  });
});

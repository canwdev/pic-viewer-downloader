import { t } from '@/lib/i18n.svelte';

const MAX_PAGES = 2000;

export function parsePageRange(input: string): number[] | null {
  const text = input.trim();
  if (!text) return null;

  const pages = new Set<number>();

  for (const part of text.split(/[,，\s]+/)) {
    if (!part) continue;

    const matched = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!matched) return null;

    const start = Number(matched[1]);
    const end = matched[2] === undefined ? start : Number(matched[2]);

    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return null;
    if (start < 1 || end < start) return null;
    if (end - start + 1 + pages.size > MAX_PAGES) return null;

    for (let page = start; page <= end; page++) pages.add(page);
  }

  if (!pages.size) return null;

  return Array.from(pages).sort((a, b) => a - b);
}

export function promptPageRange(): number[] | null {
  while (true) {
    const input = window.prompt(`${t('custom_download.title')}\n${t('custom_download.tips')}`, '1');

    if (input === null) return null;

    const pages = parsePageRange(input);
    if (pages) return pages;

    window.alert(t('custom_download.invalid'));
  }
}

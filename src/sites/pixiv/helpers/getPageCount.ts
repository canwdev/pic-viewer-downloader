/**
 * 从 Pixiv 作品卡片 DOM 中读取多图页码徽标。
 * 单图卡片没有数字徽标，返回 1。
 */
export function getPageCountFromCard(node: Element): number {
  const elements = node.querySelectorAll<HTMLElement>('span, div, p');

  for (const element of elements) {
    if (element.childElementCount > 0) continue;

    const text = element.textContent?.trim();
    if (!text || !/^\d+$/.test(text)) continue;

    const pageCount = Number(text);
    if (Number.isSafeInteger(pageCount) && pageCount > 1 && pageCount <= 9999) {
      return pageCount;
    }
  }

  return 1;
}

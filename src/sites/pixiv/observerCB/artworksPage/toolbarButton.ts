import { ThumbnailBtnType, ThumbnailButton } from '@/lib/components/Button/thumbnailButton';
import { pixivApi } from '@/sites/pixiv/api';

// artworks页作品下载按钮
export function createToolbarBtn(
  id: string,
  downloadArtwork: (btn: ThumbnailButton) => void
): void {
  const toolbar = document.querySelector<HTMLElement>('main section section');
  if (!toolbar || toolbar.querySelector(ThumbnailButton.tagNameLowerCase)) return;

  const btn = new ThumbnailButton({
    id,
    type: ThumbnailBtnType.PixivToolbar,
    enableCustomDownload: true,
    onClick: downloadArtwork
  });

  const pdlBtnWrap = toolbar.lastElementChild!.cloneNode();
  pdlBtnWrap.appendChild(btn);
  toolbar.appendChild(pdlBtnWrap);

  pixivApi
    .getArtworkPages(id)
    .then((pages) => btn.setCustomPageCount(pages.length))
    .catch(() => {});
}

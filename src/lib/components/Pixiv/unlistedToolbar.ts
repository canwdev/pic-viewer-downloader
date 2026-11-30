import {
  ThumbnailBtnType,
  ThumbnailButton,
  type ThumbnailBtnProp
} from '../Button/thumbnailButton';
import toolbarStyle from '@/assets/styles/unlistedToolbar.scss?inline';

type ToolbarProps = Omit<ThumbnailBtnProp, 'type'>;

export class UnlistedArtworkToolbar extends HTMLElement {
  private props: ToolbarProps;
  private thumbnailButton?: ThumbnailButton;

  constructor(props: ToolbarProps) {
    super();
    this.props = props;
  }

  static get tagNameLowerCase() {
    return 'pdl-unlisted-artwork-toolbar';
  }

  private render() {
    if (this.shadowRoot) return;

    const shadowRoot = this.attachShadow({ mode: 'open' });
    shadowRoot.innerHTML = `<style>${toolbarStyle}</style><div class="button-wrapper"></div>`;

    const thumbnailButton = new ThumbnailButton({
      ...this.props,
      type: ThumbnailBtnType.PixivToolbar,
      enableCustomDownload: true
    });

    const wrapper = shadowRoot.querySelector<HTMLDivElement>('.button-wrapper')!;
    wrapper.appendChild(thumbnailButton);
    this.thumbnailButton = thumbnailButton;
  }

  public setCustomPageCount(pageCount: number) {
    this.thumbnailButton?.setCustomPageCount(pageCount);
  }

  connectedCallback() {
    this.render();
  }
}

customElements.define(UnlistedArtworkToolbar.tagNameLowerCase, UnlistedArtworkToolbar);

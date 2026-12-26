import { ThumbnailButton, ThumbnailBtnType, type ThumbnailBtnProp } from './thumbnailButton';
import wrapperStyle from '@/assets/styles/artworkButton.css?inline';

type ArtworkButtonProps = Omit<ThumbnailBtnProp, 'type'> & {
  site?: 'pixiv';
};

export class ArtworkButton extends HTMLElement {
  private props: ArtworkButtonProps;

  #stickyContainer?: HTMLDivElement;
  #thumbnailButton?: ThumbnailButton;

  constructor(props: ArtworkButtonProps) {
    super();
    this.props = props;
  }

  static get tagNameLowerCase() {
    return 'pdl-artwork-button';
  }

  private render() {
    if (this.shadowRoot) return;

    const shadowRoot = this.attachShadow({ mode: 'open' });
    const btnProps = { ...this.props };
    const site = btnProps.site;

    shadowRoot.innerHTML = `<style>${wrapperStyle}</style><div class="button-wrapper rtl${site ? ' ' + site : ''}"></div>`;

    delete btnProps.site;
    const thumbnailButton = new ThumbnailButton({
      type: ThumbnailBtnType.Gallery,
      ...btnProps
    });

    site && thumbnailButton.classList.add(site);

    const stickyContainer = shadowRoot.querySelector<HTMLDivElement>('.button-wrapper')!;
    stickyContainer.appendChild(thumbnailButton);

    this.#thumbnailButton = thumbnailButton;
    this.#stickyContainer = stickyContainer;
  }

  connectedCallback() {
    this.render();
  }
}

customElements.define(ArtworkButton.tagNameLowerCase, ArtworkButton);

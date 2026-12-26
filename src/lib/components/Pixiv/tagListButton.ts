import type { Category } from '@/sites/pixiv/types';
import type { TagProps } from './artworkTagButton';
import { regexp } from '@/lib/regExp';
import { logger } from '@/lib/logger';
import { subscribeValue, type ValueLike } from '@/lib/reactiveValue';

const buttonStyle = `
  .wrapper { display: flex; align-items: center; }
  hr { border: 0; border-left: 1px solid currentColor; height: 24px; margin: 0 8px 0 16px; opacity: 0.5; }
  button {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  button:not([disabled]):hover { background-color: rgba(148, 163, 184, 0.3); }
  button:disabled { cursor: wait; opacity: 0.7; }
  .pdl-icon { display: flex; width: 24px; margin: 0 8px; align-items: center; justify-content: center; font-size: 16px; line-height: 1; }
`;

export class TagListButton extends HTMLElement {
  private btn?: HTMLButtonElement;
  private downloading: ValueLike<boolean>;
  private unsubscriber?: () => void;

  constructor(
    private tagUrl: string,
    downloading: ValueLike<boolean>,
    private handleDownload: (props: TagProps) => Promise<void>
  ) {
    super();

    this.downloading = downloading;
    this.dispatchDownload = this.dispatchDownload.bind(this);
  }

  static get tagNameLowerCase() {
    return 'pdl-tag-list-button';
  }

  private render() {
    if (this.shadowRoot) return;

    const shadowRoot = this.attachShadow({ mode: 'open' });
    shadowRoot.innerHTML = `<style>${buttonStyle}</style><div class="wrapper">
      <hr />
      <button><span class="pdl-icon">⬇️</span></button>
    </div>`;
  }

  public getTagProps(): TagProps {
    const url = new URL(this.tagUrl);
    const { searchParams, pathname } = url;

    const extractUrlMatch = regexp.userPageTags.exec(pathname);
    if (!extractUrlMatch) throw new Error(`Could not extract tag props from: ${pathname}`);

    const [, userId, urlCategory, tag] = extractUrlMatch;
    if (!tag) throw new Error(`Could not extract tag from: ${pathname}`);

    let category: Category;
    if (urlCategory === 'illustrations' || urlCategory === 'artworks') {
      category = 'illusts';
    } else {
      category = urlCategory as 'manga' | 'bookmarks';
    }

    return {
      userId,
      category,
      tag: tag,
      rest: searchParams.get('rest') === 'hide' ? 'hide' : 'show'
    } as TagProps;
  }

  public dispatchDownload(evt?: MouseEvent) {
    evt?.preventDefault();
    this.handleDownload(this.getTagProps()).catch(logger.error);
  }

  connectedCallback() {
    this.render();
    this.btn ??= this.shadowRoot!.querySelector('button')!;
    this.btn.addEventListener('click', this.dispatchDownload);

    this.unsubscriber = subscribeValue(this.downloading, (val) => {
      if (val) {
        this.setAttribute('disabled', '');
      } else {
        this.removeAttribute('disabled');
      }
    });
  }

  disconnectedCallback() {
    this.unsubscriber?.();
    this.btn?.removeEventListener('click', this.dispatchDownload);
  }

  static get observedAttributes() {
    return ['disabled'];
  }

  attributeChangedCallback(name: 'disabled', oldValue: string | null, newValue: string | null) {
    if (typeof newValue === 'string') {
      this.btn?.setAttribute('disabled', '');
    } else {
      this.btn?.removeAttribute('disabled');
    }
  }
}

customElements.define(TagListButton.tagNameLowerCase, TagListButton);

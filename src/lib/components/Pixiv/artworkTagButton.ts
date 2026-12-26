import type { Category, BookmarksRest } from '@/sites/pixiv/types';
import { regexp } from '@/lib/regExp';
import { logger } from '@/lib/logger';
import { subscribeValue, type ValueLike } from '@/lib/reactiveValue';

export interface TagProps {
  userId: string;
  category: Category;
  tag: string;
  rest: BookmarksRest;
}

const buttonStyle = `
  button {
    display: flex;
    height: 100%;
    align-items: center;
    padding: 0 8px 0 0;
    border: 0;
    border-start-end-radius: 4px;
    border-end-end-radius: 4px;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  button:disabled { cursor: wait; opacity: 0.7; }
  hr { border: 0; border-left: 1px solid currentColor; height: 24px; margin: 0 8px 0 0; opacity: 0.5; }
  .pdl-icon { display: flex; width: 24px; align-items: center; justify-content: center; font-size: 16px; line-height: 1; }
`;

export class ArtworkTagButton extends HTMLElement {
  private btn?: HTMLButtonElement;
  private ob: MutationObserver;
  private downloading: ValueLike<boolean>;
  private unsubscriber?: () => void;

  constructor(
    private tagElement: HTMLAnchorElement,
    downloading: ValueLike<boolean>,
    private handleDownload: (props: TagProps) => Promise<void>
  ) {
    super();

    this.downloading = downloading;
    this.dispatchDownload = this.dispatchDownload.bind(this);
    this.ob = new MutationObserver(() => {
      this.changeBtnColor();
    });
  }

  static get tagNameLowerCase() {
    return 'pdl-artwork-tag';
  }

  private resetTagStyle() {
    this.tagElement.style.borderTopRightRadius = '0px';
    this.tagElement.style.borderBottomRightRadius = '0px';
  }

  private changeBtnColor() {
    if (!this.btn) return;

    const { color, backgroundColor } = getComputedStyle(this.tagElement);
    this.btn.style.color = color;
    this.btn.style.backgroundColor = backgroundColor;
  }

  private render() {
    if (this.shadowRoot) return;

    const shadowRoot = this.attachShadow({ mode: 'open' });
    shadowRoot.innerHTML = `<style>${buttonStyle}</style><button>
      <hr />
      <span class="pdl-icon">⬇️</span>
    </button>`;

    this.resetTagStyle();
  }

  public getTagProps(): TagProps {
    const tagTitles = this.tagElement.querySelectorAll('div[title]');
    const tagStr = tagTitles[tagTitles.length - 1].getAttribute('title')!;

    const tag = tagStr.startsWith('#') ? tagStr.slice(1) : '未分類';

    const url = new URL(this.tagElement.href);
    const { searchParams, pathname } = url;

    const extractUrlMatch = regexp.userPageTags.exec(pathname);
    if (!extractUrlMatch) throw new Error(`Could not extract tag props from: ${pathname}`);

    const [, userId, urlCategory] = extractUrlMatch;

    let category: Category;
    if (urlCategory === 'illustrations' || urlCategory === 'artworks') {
      category = 'illusts';
    } else {
      category = urlCategory as 'manga' | 'bookmarks';
    }

    return {
      userId,
      category,
      tag,
      rest: searchParams.get('rest') === 'hide' ? 'hide' : 'show'
    } as TagProps;
  }

  public dispatchDownload() {
    this.handleDownload(this.getTagProps()).catch(logger.error);
  }

  connectedCallback() {
    this.render();
    this.btn ??= this.shadowRoot!.querySelector('button')!;
    this.changeBtnColor();
    this.btn.addEventListener('click', this.dispatchDownload);

    this.unsubscriber = subscribeValue(this.downloading, (val) => {
      if (val) {
        this.setAttribute('disabled', '');
      } else {
        this.removeAttribute('disabled');
      }
    });

    this.ob.observe(this.tagElement, {
      attributes: true,
      attributeFilter: ['class']
    });
  }

  disconnectedCallback() {
    this.unsubscriber?.();
    this.btn?.removeEventListener('click', this.dispatchDownload);
    this.ob.disconnect();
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

customElements.define(ArtworkTagButton.tagNameLowerCase, ArtworkTagButton);

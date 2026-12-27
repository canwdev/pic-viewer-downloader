import { t } from '@/lib/i18n';
import type { TwitterTweetMeta } from './capture';

export type QuoteTargetChoice = 'original' | 'quoted' | null;

export function selectTweetTarget(
  original: TwitterTweetMeta,
  quoted: TwitterTweetMeta
): Promise<QuoteTargetChoice> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,0.45);font-family:system-ui,-apple-system,sans-serif;color:#1e293b;';

    const panel = document.createElement('div');
    panel.style.cssText =
      'box-sizing:border-box;width:min(340px,calc(100vw - 32px));padding:16px;border-radius:12px;background:#fff;box-shadow:0 24px 60px rgba(0,0,0,0.3);display:flex;flex-direction:column;gap:12px;';
    panel.addEventListener('click', (event) => event.stopPropagation());

    const title = document.createElement('h3');
    title.style.cssText = 'margin:0;font-size:15px;font-weight:700;';
    title.textContent = t('twitter.quote.title');
    panel.appendChild(title);

    const buttonStyle =
      'box-sizing:border-box;width:100%;padding:8px 10px;border:1px solid rgba(15,23,42,0.14);border-radius:8px;background:#fff;color:#1e293b;font:inherit;font-size:13px;text-align:left;cursor:pointer;';
    const cancelStyle =
      'align-self:flex-end;padding:6px 12px;border:1px solid rgba(15,23,42,0.14);border-radius:8px;background:#fff;color:#475569;font:inherit;font-size:13px;cursor:pointer;';

    const makeButton = (handle: TwitterTweetMeta, action: 'original' | 'quoted') => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.style.cssText = buttonStyle;
      const name = `${handle.artist || 'twitter'} (@${handle.screenName || handle.artist || ''})`;
      btn.textContent = `${t(action === 'original' ? 'twitter.quote.original' : 'twitter.quote.quoted')} · ${name}`;
      btn.addEventListener('click', () => finish(action));
      return btn;
    };

    panel.appendChild(makeButton(original, 'original'));
    panel.appendChild(makeButton(quoted, 'quoted'));

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.style.cssText = cancelStyle;
    cancel.textContent = t('twitter.quote.cancel');
    cancel.addEventListener('click', () => finish(null));
    panel.appendChild(cancel);

    overlay.appendChild(panel);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish(null);
    };

    const finish = (choice: QuoteTargetChoice) => {
      document.removeEventListener('keydown', onKeyDown, true);
      overlay.remove();
      resolve(choice);
    };

    overlay.addEventListener('click', () => finish(null));
    document.addEventListener('keydown', onKeyDown, true);
    document.body.appendChild(overlay);
  });
}

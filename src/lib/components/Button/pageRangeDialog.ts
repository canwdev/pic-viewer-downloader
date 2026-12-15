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

function closeHost(host: HTMLDivElement) {
  host.remove();
}

export function promptPageRange(): Promise<number[] | null> {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    host.className = 'pdl-page-range-dialog';
    host.style.position = 'fixed';
    host.style.inset = '0';
    host.style.zIndex = '2147483647';

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>
      :host {
        all: initial;
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      }

      .backdrop {
        position: fixed;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(0, 0, 0, 0.35);
      }

      .panel {
        width: min(340px, 100%);
        box-sizing: border-box;
        padding: 18px;
        border-radius: 12px;
        background: #fff;
        color: #262626;
        box-shadow: 0 16px 48px rgba(0, 0, 0, 0.28);
      }

      .title {
        margin: 0 0 6px;
        font-size: 16px;
        font-weight: 700;
      }

      .tips {
        margin: 0 0 12px;
        color: #737373;
        font-size: 12px;
        line-height: 1.5;
      }

      input {
        display: block;
        width: 100%;
        box-sizing: border-box;
        height: 36px;
        padding: 0 10px;
        border: 1px solid #d4d4d4;
        border-radius: 8px;
        outline: none;
        color: inherit;
        background: #fff;
        font: inherit;
        font-size: 14px;
      }

      input:focus {
        border-color: #6495ed;
        box-shadow: 0 0 0 3px rgba(100, 149, 237, 0.18);
      }

      .error {
        display: none;
        margin-top: 8px;
        color: #dc2626;
        font-size: 12px;
      }

      .error.visible {
        display: block;
      }

      .actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 16px;
      }

      button {
        min-width: 72px;
        height: 34px;
        padding: 0 14px;
        border: none;
        border-radius: 8px;
        font: inherit;
        font-size: 14px;
        cursor: pointer;
      }

      .cancel {
        color: #525252;
        background: #f5f5f5;
      }

      .cancel:hover {
        background: #e5e5e5;
      }

      .confirm {
        color: #fff;
        background: #6495ed;
      }

      .confirm:hover {
        background: #4f7fdb;
      }
    </style>
    <div class="backdrop">
      <div class="panel" role="dialog" aria-modal="true">
        <p class="title">${t('custom_download.title')}</p>
        <p class="tips">${t('custom_download.tips')}</p>
        <input type="text" inputmode="numeric" placeholder="${t('custom_download.placeholder')}" />
        <div class="error"></div>
        <div class="actions">
          <button type="button" class="cancel">${t('custom_download.cancel')}</button>
          <button type="button" class="confirm">${t('custom_download.confirm')}</button>
        </div>
      </div>
    </div>`;

    const input = shadow.querySelector<HTMLInputElement>('input')!;
    const error = shadow.querySelector<HTMLDivElement>('.error')!;
    const cancel = shadow.querySelector<HTMLButtonElement>('.cancel')!;
    const confirm = shadow.querySelector<HTMLButtonElement>('.confirm')!;
    const backdrop = shadow.querySelector<HTMLDivElement>('.backdrop')!;

    let settled = false;

    const finish = (result: number[] | null) => {
      if (settled) return;

      settled = true;
      window.removeEventListener('keydown', onKeyDown, true);
      shadow.removeEventListener('keydown', onKeyDown as EventListener, true);
      input.removeEventListener('keydown', onKeyDown);
      closeHost(host);
      resolve(result);
    };

    const submit = () => {
      const pages = parsePageRange(input.value);

      if (!pages) {
        error.textContent = t('custom_download.invalid');
        error.classList.add('visible');
        input.focus();
        return;
      }

      finish(pages);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish(null);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        submit();
      }
    };

    confirm.addEventListener('click', submit);
    cancel.addEventListener('click', () => finish(null));
    input.addEventListener('input', () => error.classList.remove('visible'));
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) finish(null);
    });
    // 同时监听 window 捕获阶段、shadow root 和输入框，确保回车/Esc 始终生效，
    // 不受页面自身快捷键或事件拦截影响。
    window.addEventListener('keydown', onKeyDown, true);
    shadow.addEventListener('keydown', onKeyDown as EventListener, true);
    input.addEventListener('keydown', onKeyDown);

    document.body.appendChild(host);
    requestAnimationFrame(() => input.focus());
  });
}

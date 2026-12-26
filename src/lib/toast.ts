import { reactive } from 'vue';

export type ToastType = 'success' | 'warning' | 'error';

export interface ToastSettings {
  message: string;
  type?: ToastType;
  timeout?: number;
  autohide?: boolean;
  action?: {
    label: string;
    response: () => void;
  };
  callback?: (options: { status: 'closed' }) => void;
}

export interface ToastItem extends ToastSettings {
  id: number;
  timer?: number;
}

export const toasts = reactive<ToastItem[]>([]);
let nextId = 0;

export function pushToast(settings: ToastSettings): number {
  const id = ++nextId;
  const item: ToastItem = { ...settings, id };

  if (item.autohide !== false) {
    item.timer = window.setTimeout(() => dismissToast(id), item.timeout ?? 3000);
  }

  toasts.push(item);
  return id;
}

export function dismissToast(id: number) {
  const index = toasts.findIndex((item) => item.id === id);
  if (index === -1) return;

  const [item] = toasts.splice(index, 1);
  if (item.timer) clearTimeout(item.timer);
  item.callback?.({ status: 'closed' });
}

export function triggerToastAction(id: number) {
  const item = toasts.find((item) => item.id === id);
  if (!item) return;

  item.action?.response();
  dismissToast(id);
}

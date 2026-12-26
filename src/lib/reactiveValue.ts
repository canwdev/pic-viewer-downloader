import { watch } from 'vue';

export interface ReactiveValue<T> {
  readonly current: T;
  subscribe(callback: (value: T) => void): () => void;
}

export type ValueLike<T> = {
  readonly current?: T;
  subscribe?: (callback: (value: T) => void) => () => void;
};

export function createReactiveValue<T>(getter: () => T, deep = false): ReactiveValue<T> {
  return {
    get current() {
      return getter();
    },
    subscribe(callback: (value: T) => void) {
      return watch(getter, callback, { immediate: true, deep });
    }
  };
}

export function subscribeValue<T>(value: ValueLike<T>, callback: (value: T) => void): () => void {
  if (typeof value.subscribe === 'function') return value.subscribe(callback);
  if ('current' in value) callback(value.current as T);
  return () => {};
}

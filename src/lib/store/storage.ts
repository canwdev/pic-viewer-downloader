import { reactive, watch } from 'vue';
import { isPlainObject } from '../util';

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

type LocalStorageBaseValueType =
  | number
  | string
  | boolean
  | null
  | Array<LocalStorageBaseValueType>;

type LocalStorageValueType = LocalStorageState | LocalStorageBaseValueType;

type LocalStorageState = {
  [k: string]: LocalStorageValueType;
};

function mergeDeepState<T extends LocalStorageState>(patch: DeepPartial<T>, stateToPatch: T): T {
  for (const key of Object.keys(patch)) {
    if (!(key in stateToPatch)) continue;

    const patchVal = patch[key];
    const stateVal = stateToPatch[key];

    if (isPlainObject(patchVal) && isPlainObject(stateVal)) {
      mergeDeepState(patchVal as DeepPartial<LocalStorageState>, stateVal as LocalStorageState);
    } else if (patchVal !== undefined) {
      (stateToPatch[key] as LocalStorageBaseValueType) = patchVal as LocalStorageBaseValueType;
    }
  }

  return stateToPatch;
}

export type PersistedStore<
  State extends LocalStorageState,
  Proto extends object & ThisType<State> = object & ThisType<State>
> = State & Proto & { $update(updater: (state: State) => State): State };

export function createPersistedStore<
  State extends LocalStorageState,
  Proto extends object & ThisType<State> = object & ThisType<State>
>(key: string, initialValue: State, proto?: Proto): PersistedStore<State, Proto> {
  const storageValue = window.localStorage.getItem(key);
  const rawState = storageValue
    ? mergeDeepState(JSON.parse(storageValue), JSON.parse(JSON.stringify(initialValue)))
    : JSON.parse(JSON.stringify(initialValue));

  const state = reactive(rawState) as State;

  if (proto) {
    const descriptors = Object.getOwnPropertyDescriptors(proto);
    for (const descriptor of Object.values(descriptors)) descriptor.configurable = true;
    Object.defineProperties(state, descriptors);
  }

  Object.defineProperty(state, '$update', {
    enumerable: false,
    value(updater: (state: State) => State) {
      const patch = updater(state);
      if (patch && typeof patch === 'object') Object.assign(state, patch);
      return state;
    }
  });

  watch(
    state,
    () => {
      const snapshot: LocalStorageState = {};
      for (const field of Object.keys(initialValue)) {
        const value = state[field];
        if (JSON.stringify(value) !== JSON.stringify(initialValue[field])) {
          snapshot[field] = value;
        }
      }

      if (Object.keys(snapshot).length) {
        window.localStorage.setItem(key, JSON.stringify(snapshot));
      } else {
        window.localStorage.removeItem(key);
      }
    },
    { deep: true, flush: 'sync' }
  );

  return state as PersistedStore<State, Proto>;
}

// 起動元と表示側が別タブにまたがる実行状態を、モジュールシングルトンとして持つ。
// React からは useSyncExternalStore(subscribe, get) で購読する

/**
 * Creates a store for useSyncExternalStore.
 * @param {T} initial - The initial value.
 * @returns {{ get: () => T; set: (next: T) => void; subscribe: (listener: () => void) => () => void }} The getter, the setter that notifies the subscribers, and subscribe.
 */
export function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: (): T => value,
    set: (next: T): void => {
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

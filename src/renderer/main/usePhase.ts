import { useEffect, useState, useSyncExternalStore } from 'react';
import { createStore } from './createStore';

export type ActionPhase =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'message'; message: string; color: 'success' | 'danger' | 'info' };

/**
 * Creates the phase of one action button as a store for useSyncExternalStore.
 * 旧 lib/buttonTransition(loading → message → 3 秒後に復帰)に相当する。
 * @returns {object} The store and its transitions.
 */
export function createPhaseStore() {
  const { get, set, subscribe } = createStore<ActionPhase>({ kind: 'idle' });
  let timer: ReturnType<typeof setTimeout> | undefined;

  // 前回の復帰タイマーを残したまま次の遷移をすると、3 秒前の操作の
  // タイマーが発火して loading 中に idle へ戻される(ボタンが再度押せて
  // 多重実行につながる)ため、遷移のたびに必ず消す
  const start = () => {
    clearTimeout(timer);
    set({ kind: 'loading' });
  };
  const finish = (message: string, color: 'success' | 'danger' | 'info') => {
    clearTimeout(timer);
    set({ kind: 'message', message, color });
    timer = setTimeout(() => set({ kind: 'idle' }), 3000);
  };
  // 旧 openPackageFolder の成功時(メッセージなしで 3 秒後に復帰)
  const finishSilently = () => {
    clearTimeout(timer);
    timer = setTimeout(() => set({ kind: 'idle' }), 3000);
  };
  const reset = () => {
    clearTimeout(timer);
    set({ kind: 'idle' });
  };
  return { get, subscribe, start, finish, finishSilently, reset };
}

/**
 * Manages the button state of one action button.
 * @returns {object} The phase and its transitions.
 */
export function usePhase() {
  const [store] = useState(createPhaseStore);
  const phase = useSyncExternalStore(store.subscribe, store.get);
  useEffect(() => store.reset, [store]);
  const { start, finish, finishSilently, reset } = store;
  return { phase, start, finish, finishSilently, reset };
}

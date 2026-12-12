import { describe, expect, it, vi } from 'vitest';
import { createStore } from './createStore';

describe('createStore', () => {
  it('set した値を get で返し、購読者に知らせる', () => {
    const store = createStore('');
    const listener = vi.fn();
    store.subscribe(listener);
    store.set('C:\\aviutl');
    expect(store.get()).toBe('C:\\aviutl');
    expect(listener).toHaveBeenCalledOnce();
  });

  it('購読を解除した後は知らせない', () => {
    const store = createStore(false);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    store.set(true);
    expect(listener).not.toHaveBeenCalled();
  });
});

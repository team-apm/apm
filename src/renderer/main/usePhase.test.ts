import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPhaseStore } from './usePhase';

describe('createPhaseStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('実行中 → 結果の表示 → 3 秒後に待機へ戻る', () => {
    const phase = createPhaseStore();
    expect(phase.get()).toEqual({ kind: 'idle' });
    phase.start();
    expect(phase.get()).toEqual({ kind: 'loading' });
    phase.finish('インストール完了', 'success');
    expect(phase.get()).toEqual({
      kind: 'message',
      message: 'インストール完了',
      color: 'success',
    });
    vi.advanceTimersByTime(2999);
    expect(phase.get().kind).toBe('message');
    vi.advanceTimersByTime(1);
    expect(phase.get()).toEqual({ kind: 'idle' });
  });

  it('結果の表示中に次を始めると、前回の復帰で待機へ戻されない', () => {
    const phase = createPhaseStore();
    phase.start();
    phase.finish('エラーが発生しました。', 'danger');
    vi.advanceTimersByTime(2000);
    phase.start();
    vi.advanceTimersByTime(5000);
    expect(phase.get()).toEqual({ kind: 'loading' });
  });

  it('メッセージなしで終えると、実行中のまま 3 秒後に待機へ戻る', () => {
    const phase = createPhaseStore();
    phase.start();
    phase.finishSilently();
    vi.advanceTimersByTime(2999);
    expect(phase.get()).toEqual({ kind: 'loading' });
    vi.advanceTimersByTime(1);
    expect(phase.get()).toEqual({ kind: 'idle' });
  });

  it('reset はすぐに待機へ戻し、復帰を待たない', () => {
    const phase = createPhaseStore();
    const listener = vi.fn();
    phase.subscribe(listener);
    phase.start();
    phase.reset();
    expect(phase.get()).toEqual({ kind: 'idle' });
    expect(vi.getTimerCount()).toBe(0);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

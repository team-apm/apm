import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPhase, runPackagesListCheck } from './packagesListCheck';

describe('runPackagesListCheck', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('再取得の間は実行中、終われば「更新完了」を 3 秒出して待機へ戻る', async () => {
    let resolve = () => {};
    const running = runPackagesListCheck(
      () => new Promise<void>((r) => (resolve = r)),
    );
    expect(getPhase()).toEqual({ kind: 'loading' });
    resolve();
    await running;
    expect(getPhase()).toEqual({
      kind: 'message',
      message: '更新完了',
      color: 'success',
    });
    vi.advanceTimersByTime(3000);
    expect(getPhase()).toEqual({ kind: 'idle' });
  });

  it('再取得に失敗すると「エラーが発生しました。」を出す', async () => {
    await runPackagesListCheck(() => Promise.reject(new Error('offline')));
    expect(getPhase()).toEqual({
      kind: 'message',
      message: 'エラーが発生しました。',
      color: 'danger',
    });
  });
});

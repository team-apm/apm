import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invalidatePackages } from '../invalidate';
import { getPhase, runPackagesListCheck } from './packagesListCheck';

vi.mock('../invalidate', () => ({ invalidatePackages: vi.fn() }));

describe('runPackagesListCheck', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('再取得の間は実行中、終われば「更新完了」を 3 秒出して待機へ戻る', async () => {
    let resolve: (allDownloaded: boolean) => void = () => {};
    const running = runPackagesListCheck(
      () => new Promise((r) => (resolve = r)),
    );
    expect(getPhase()).toEqual({ kind: 'loading' });
    resolve(true);
    await running;
    expect(getPhase()).toEqual({
      kind: 'message',
      message: '更新完了',
      color: 'success',
    });
    vi.advanceTimersByTime(3000);
    expect(getPhase()).toEqual({ kind: 'idle' });
  });

  it('取得できない取得先があれば「取得できないデータがあります」を出し、取得できた分は一覧に反映する', async () => {
    await runPackagesListCheck(() => Promise.resolve(false));
    expect(getPhase()).toEqual({
      kind: 'message',
      message: '取得できないデータがあります',
      color: 'danger',
    });
    expect(invalidatePackages).toHaveBeenCalledOnce();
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

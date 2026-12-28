import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { needsDownload, settledModified } from './dataFreshness';

const HOUR = 60 * 60 * 1000;
const published = Date.parse('2026-01-01T00:00:00Z');

describe('needsDownload', () => {
  it('公開から 24 時間たつ前に取得したものは、取り直す', () => {
    expect(needsDownload(published, published, published + 23 * HOUR)).toBe(
      true,
    );
  });

  it('公開から 24 時間たった後に取得したものは、取り直さない', () => {
    expect(needsDownload(published, published, published + 24 * HOUR)).toBe(
      false,
    );
  });

  it('取得した後に新しいものが公開されたら、取り直す', () => {
    expect(needsDownload(published, published - HOUR, Infinity)).toBe(true);
  });
});

describe('settledModified', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  it('公開から 24 時間たつまでは公開日時より前を返し、たった後は公開日時を返す', () => {
    vi.setSystemTime(published + 23 * HOUR);
    expect(settledModified(published)).toBeLessThan(published);

    vi.setSystemTime(published + 24 * HOUR);
    expect(settledModified(published)).toBe(published);
  });
});

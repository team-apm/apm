import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mayBeStale, settledModified } from './dataFreshness';

const HOUR = 60 * 60 * 1000;
const published = Date.parse('2026-01-01T00:00:00Z');

describe('mayBeStale', () => {
  it('公開から 24 時間たつ前に取得したものだけ、古いかもしれないとみなす', () => {
    expect(mayBeStale(published, published + 23 * HOUR)).toBe(true);
    expect(mayBeStale(published, published + 24 * HOUR)).toBe(false);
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

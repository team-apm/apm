import { describe, expect, it } from 'vitest';
import { installFailureMessage } from './installResultMessages';

describe('installFailureMessage', () => {
  it('キャンセルは info で伝える', () => {
    expect(installFailureMessage('canceled')).toEqual({
      message: 'インストールがキャンセルされました。',
      color: 'info',
    });
  });

  it('更新の中止は、失敗と区別できるよう info で伝える', () => {
    expect(installFailureMessage('updateCanceled')).toEqual({
      message: '更新を中止しました。',
      color: 'info',
    });
  });

  it('破損による中止は danger で伝える', () => {
    expect(installFailureMessage('corrupt')).toEqual({
      message: 'ファイルが一致しないため中止しました。',
      color: 'danger',
    });
  });

  it('表に無い結果(installFailed)は汎用のエラー文言になる', () => {
    expect(installFailureMessage('installFailed')).toEqual({
      message: 'エラーが発生しました。',
      color: 'danger',
    });
  });
});

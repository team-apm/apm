import { describe, expect, it } from 'vitest';
import { shouldLoadEditorPackages } from './editorPackagesBinding';

const loadedFromA = { installationPath: 'C:\\A', syncedText: '[{"id":"a"}]' };

describe('shouldLoadEditorPackages', () => {
  it('インストール先が未確定なら読み込まない', () => {
    expect(shouldLoadEditorPackages(null, '', '')).toBe(false);
  });

  it('まだ何も読み込んでいなければ読み込む', () => {
    expect(shouldLoadEditorPackages(null, 'C:\\A', '')).toBe(true);
  });

  it('読み込む前に入力されていたら、その入力を消さない', () => {
    expect(shouldLoadEditorPackages(null, 'C:\\A', '[]')).toBe(false);
  });

  it('同じインストール先のままなら読み直さない', () => {
    expect(shouldLoadEditorPackages(loadedFromA, 'C:\\A', '[]')).toBe(false);
  });

  it('インストール先が変わり、未保存の編集がなければ新しいインストール先から読み直す', () => {
    expect(
      shouldLoadEditorPackages(loadedFromA, 'C:\\B', loadedFromA.syncedText),
    ).toBe(true);
  });

  it('インストール先が変わっても、未保存の編集があれば読み直さずに残す', () => {
    expect(shouldLoadEditorPackages(loadedFromA, 'C:\\B', '[]')).toBe(false);
  });
});

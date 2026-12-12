import { describe, expect, it } from 'vitest';
import { abortsBatchInstall } from './batchInstallAbort';

describe('abortsBatchInstall', () => {
  it.each(['redownloadFailed', 'corrupt'])(
    '%s で一括インストール全体を止める',
    (result) => {
      expect(abortsBatchInstall(result)).toBe(true);
    },
  );

  it.each(['success', 'installFailed', 'canceled', 'downloadFailed'])(
    '%s では止めずに次へ進む',
    (result) => {
      expect(abortsBatchInstall(result)).toBe(false);
    },
  );
});

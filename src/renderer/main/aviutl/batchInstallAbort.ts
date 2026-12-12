// 'corrupt' は integrity 不一致の確認でユーザーが中止を選んだ結果なので、残りも止める。
// 'redownloadFailed' は再取得まで失敗した状態。'downloadFailed' を含めないのは、
// 1 件のリンク切れで残りのパッケージまで入らなくなるため(件数だけ数えて次へ進む)
const ABORT_RESULTS: ReadonlySet<string> = new Set([
  'redownloadFailed',
  'corrupt',
]);

/**
 * Returns whether the batch install should stop at this install result.
 * @param {string} result - The result of installProgram / installPackage.
 * @returns {boolean} True to abort the whole batch install.
 */
export function abortsBatchInstall(result: string): boolean {
  return ABORT_RESULTS.has(result);
}

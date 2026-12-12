// downloadFailed は入れない。1 件のリンク切れで残りまで入らなくなるため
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

// 既定の取得先(jsDelivr)は、公開してから最大 12 時間、list.json だけが新しく、
// ほかのファイルは古いままの応答を返しうる(s-maxage=43200)。余裕を見て倍にする
const SETTLE_MS = 24 * 60 * 60 * 1000;

/**
 * Returns whether a file has to be downloaded again, either because a newer one
 * was published or because it was downloaded too soon after being published.
 * @param {number} modified - When the file was published (epoch ms).
 * @param {number} downloadedModified - The published time recorded at the last download.
 * @param {number} downloadedAt - When the file was last downloaded.
 * @returns {boolean} Whether to download the file.
 */
export function needsDownload(
  modified: number,
  downloadedModified: number,
  downloadedAt: number,
): boolean {
  return downloadedModified < modified || downloadedAt < modified + SETTLE_MS;
}

/**
 * Returns the published time to record for a file whose download time is not
 * recorded. It stays older than `modified` while the file may be stale, so that
 * the file is downloaded again on the next startup.
 * @param {number} modified - When the file was published (epoch ms).
 * @returns {number} The time to record.
 */
export function settledModified(modified: number): number {
  return Math.min(modified, Date.now() - SETTLE_MS);
}

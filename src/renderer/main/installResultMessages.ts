type FailureMessage = { message: string; color: 'info' | 'danger' };

const FAILURE_MESSAGES: Record<string, FailureMessage> = {
  canceled: { message: 'インストールがキャンセルされました。', color: 'info' },
  updateCanceled: { message: '更新を中止しました。', color: 'info' },
  downloadFailed: {
    message: 'ダウンロード中にエラーが発生しました。',
    color: 'danger',
  },
  corrupt: {
    message: 'ファイルが一致しないため中止しました。',
    color: 'danger',
  },
  redownloadFailed: {
    message: 'ファイルのダウンロードに失敗しました。',
    color: 'danger',
  },
  noVersionData: {
    message: 'バージョンデータが存在しません。',
    color: 'danger',
  },
  notSupported: { message: '未対応のスクリプトです。', color: 'danger' },
  redirectNotFound: {
    message: '指定されたパッケージは存在しません。',
    color: 'danger',
  },
  noScript: { message: 'スクリプトが含まれていません。', color: 'danger' },
  containsPlugin: {
    message: 'プラグインが含まれているためインストールできません。',
    color: 'danger',
  },
};

/**
 * Returns the message shown for a failed install result.
 * @param {string} result - The install result other than 'success'.
 * @returns {FailureMessage} The message and its color.
 */
export function installFailureMessage(result: string): FailureMessage {
  // installFailed など表に無い結果は、詳細を main プロセスのログに残してある
  return (
    FAILURE_MESSAGES[result] ?? {
      message: 'エラーが発生しました。',
      color: 'danger',
    }
  );
}

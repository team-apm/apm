/** The installation whose editorPackages.json the editor text belongs to. */
export type EditorBinding = {
  installationPath: string;
  /** The editor text right after the last load from or save to that installation. */
  syncedText: string;
};

/**
 * Returns whether to replace the editor text with the editorPackages.json of
 * the current installation.
 * @param {EditorBinding | null} binding - What the editor text belongs to, or null before the first load.
 * @param {string} currentPath - The current installationPath ('' while undecided).
 * @param {string} editorText - The current editor text.
 * @returns {boolean} True to load from currentPath.
 */
export function shouldLoadEditorPackages(
  binding: EditorBinding | null,
  currentPath: string,
  editorText: string,
): boolean {
  if (!currentPath) return false;
  if (binding?.installationPath === currentPath) return false;
  // 未保存の編集は読み直しで捨てない。前のインストール先に結びつけたまま残し、
  // 保存すればそちらへ書く
  return editorText === (binding?.syncedText ?? '');
}

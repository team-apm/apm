/**
 * Returns the extension of the last path segment, like `path.extname`.
 * @param {string} p - A path or URL.
 * @returns {string} The extension including the leading dot, or an empty string.
 */
export function extname(p: string) {
  // node:path は renderer から import できない。区切りに \ も含めるのは本番の
  // Windows(path.win32)と同じ結果にするため
  const base =
    p
      .replace(/[/\\]+$/, '')
      .split(/[/\\]/)
      .pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot <= 0 || base === '..' ? '' : base.slice(dot);
}

import { remove, rename, writeJson } from 'fs-extra';
import { randomUUID } from 'node:crypto';

/**
 * Writes JSON to a temporary file and renames it over the target.
 * 実ファイルへ直接 writeJson すると、書き込み中の電断・強制終了・ディスクフルで
 * 途中まで書かれた不正 JSON が残る。同じディレクトリ内の rename は原子的に置き換わる。
 * 一時ファイル名を書き込みごとに変えるので、同じファイルへの並行した書き込みでも
 * 一時ファイルを取り合わない(最後に rename したものが残る)。
 * @param {string} filePath - The target file.
 * @param {unknown} object - The value to write.
 * @param {object} [options] - Passed to writeJson.
 * @param {number} [options.spaces] - The indentation.
 */
export async function writeJsonAtomic(
  filePath: string,
  object: unknown,
  options?: { spaces?: number },
): Promise<void> {
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    await writeJson(tempPath, object, options);
    await rename(tempPath, filePath);
  } catch (e) {
    await remove(tempPath).catch(() => undefined);
    throw e;
  }
}

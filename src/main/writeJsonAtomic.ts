import { randomUUID } from 'node:crypto';
import { remove, rename, writeJson } from 'fs-extra';

/**
 * Writes JSON to a temporary file and renames it over the target.
 * 実ファイルへ直接 writeJson すると、書き込み中の強制終了やディスクフルで
 * 途中まで書かれた不正 JSON が残る。
 * 一時ファイル名を毎回変えるのは、直列化していない呼び出し元が同じファイルへ並行して書いても一時ファイルを取り合わないようにするため。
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

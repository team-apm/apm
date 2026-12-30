import { randomUUID } from 'node:crypto';
import { lstatSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { dialog, shell, type BrowserWindow } from 'electron';
import log from 'electron-log/main';
import { rm, writeFile } from 'fs-extra';
import { isParent } from '../apmPath';
import type { Installation } from '../installation';
import { safeRemove } from '../safeRemove';

export type TrashResult =
  | { status: 'success' }
  /** The trash is unavailable, and the user refused to delete the files permanently. */
  | { status: 'declined'; remaining: string[] }
  | { status: 'failed'; filename: string; remaining: string[] };

/**
 * Returns whether the trash works for the files in the folder.
 * @param {string} dir - The folder to check.
 * @returns {Promise<boolean>} False only if a new file cannot be moved to the trash.
 */
async function isTrashAvailable(dir: string): Promise<boolean> {
  // trashItem のエラーからは、使用中のファイルか、ごみ箱を使えない場所かを見分けられない
  // (Windows の Electron はどちらも同じ文言で返す)
  const probe = path.join(dir, `apm-trash-check-${randomUUID()}.tmp`);
  try {
    await writeFile(probe, '');
  } catch {
    return true;
  }
  try {
    await shell.trashItem(probe);
    return true;
  } catch {
    await rm(probe, { force: true }).catch(log.error);
    return false;
  }
}

/**
 * Returns the lines listing the files for a dialog.
 * @param {string[]} filenames - The files to list.
 * @returns {string[]} Up to 10 files and the number of the others.
 */
export function listFiles(filenames: string[]): string[] {
  return [
    ...filenames.slice(0, 10).map((name) => `・${name}`),
    ...(filenames.length > 10 ? [`ほか ${filenames.length - 10} 件`] : []),
  ];
}

/**
 * Moves the files to the trash in order, stopping at the first failure. Where
 * the trash is unavailable, deletes them permanently if the user agrees.
 * If the files are on several drives, asks before moving any of them.
 * @param {BrowserWindow} win - The parent window of the dialog.
 * @param {Installation} inst - The target installation.
 * @param {string[]} filenames - The files, relative to the installation path.
 * @param {object} confirmation - The texts of the dialog asking for the permanent deletion.
 * @param {string} confirmation.message - The question.
 * @param {string} confirmation.onCancel - What happens if the user cancels.
 * @returns {Promise<TrashResult>} The result, with the files that still exist.
 */
export async function trashFiles(
  win: BrowserWindow,
  inst: Installation,
  filenames: string[],
  confirmation: { message: string; onCancel: string },
): Promise<TrashResult> {
  // existsSync ではリンク先の無いシンボリックリンクを見落とす
  const stat = (filename: string) => {
    try {
      return lstatSync(path.join(inst.path, filename));
    } catch (e) {
      // throwIfNoEntry では、親がファイルのとき(ENOTDIR)に例外になる
      const { code } = e as NodeJS.ErrnoException;
      if (code === 'ENOENT' || code === 'ENOTDIR') return undefined;
      throw e;
    }
  };
  // 不正なデータが指すインストール先の外のファイルは、ダイアログに出さない
  const existing = () =>
    filenames.filter(
      (name) => isParent(inst.path, path.join(inst.path, name)) && stat(name),
    );
  const remaining = () =>
    existing().map((name) =>
      stat(name)?.isDirectory() ? `${name}(フォルダごと)` : name,
    );
  const confirm = async () => {
    const { response } = await dialog.showMessageBox(win, {
      title: '確認',
      message: `インストール先ではごみ箱を使えません。${confirmation.message}`,
      detail: [
        `完全に削除すると、元に戻せません。${confirmation.onCancel}`,
        '',
        '削除するファイル:',
        ...listFiles(remaining()),
      ].join('\n'),
      type: 'warning',
      buttons: ['キャンセル', '完全に削除'],
      defaultId: 0,
      cancelId: 0,
    });
    return response === 1;
  };

  let confirmed = false;
  let foldersToCheck: string[] = [];
  // 一部を移したあとで断られると、元の状態に戻せない。ふだんは確かめない。
  // 確かめるたびに、試し用のファイルが利用者のごみ箱に残るため
  try {
    const folders = new Set(
      existing().map((name) => path.dirname(path.join(inst.path, name))),
    );
    const drives = new Set(
      [...folders].map(
        // Windows では、同じ PC の共有フォルダへのリンクも dev が同じになる
        (folder) =>
          `${statSync(folder).dev} ${path.parse(realpathSync(folder)).root}`,
      ),
    );
    if (drives.size > 1) foldersToCheck = [...folders];
  } catch (e) {
    // 読めないファイルは、下の繰り返しでも失敗して名前が分かる
    log.error(e);
  }
  for (const folder of foldersToCheck) {
    if (await isTrashAvailable(folder)) continue;
    if (!(await confirm()))
      return { status: 'declined', remaining: remaining() };
    confirmed = true;
    break;
  }

  for (const filename of filenames) {
    const filePath = path.join(inst.path, filename);
    try {
      if (!isParent(inst.path, filePath))
        throw new Error(
          `An invalid delete operation was attempted. ${filePath}`,
        );
      if (!stat(filename)) continue;
      // 同意のあともごみ箱を試す。中のフォルダだけが別のドライブのことがあるため
      try {
        await shell.trashItem(filePath);
        continue;
      } catch (e) {
        if (await isTrashAvailable(path.dirname(filePath))) throw e;
        log.warn(`The trash is unavailable. ${filePath}`, e);
      }
      if (!confirmed) {
        if (!(await confirm()))
          return { status: 'declined', remaining: remaining() };
        confirmed = true;
      }
      await safeRemove(filePath, inst.path);
    } catch (e) {
      log.error(e);
      return { status: 'failed', filename, remaining: remaining() };
    }
  }
  return { status: 'success' };
}

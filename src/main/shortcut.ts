import { shell } from 'electron';
import { existsSync, unlinkSync } from 'fs-extra';
import path from 'node:path';

const getShortcutPath = (appDataPath: string) =>
  path.join(appDataPath, 'Microsoft/Windows/Start Menu/Programs', 'AviUtl.lnk');

/**
 * Returns whether the shortcut points to the given executable.
 * @param {string} shortcutPath - The path to the shortcut
 * @param {string} exePath - The path to the executable
 * @returns {boolean} Whether the shortcut points to the executable
 */
function pointsTo(shortcutPath: string, exePath: string) {
  const normalize = (p: string) => path.normalize(p).toLowerCase();
  return (
    normalize(shell.readShortcutLink(shortcutPath).target) ===
    normalize(exePath)
  );
}

/**
 * Returns whether apm is considered to have created the shortcut.
 * 作ったときに記録を残す方式は、記録を持たない既存の利用者のショートカットを
 * 見分けられないので採らない
 * @param {string} shortcutPath - The path to the shortcut
 * @param {string} installationPath - The installation path saved in the config
 * @returns {boolean} Whether apm is considered to have created the shortcut
 */
function isCreatedByApm(shortcutPath: string, installationPath: string) {
  return pointsTo(shortcutPath, path.join(installationPath, 'aviutl.exe'));
}

/**
 * Add a shortcut to the Start menu, unless one not created by apm exists
 * @param {string} appDataPath - The path to AppData
 * @param {string} targetEXE - The path to aviutl.exe
 * @param {string} installationPath - The installation path saved in the config
 */
export function addAviUtlShortcut(
  appDataPath: string,
  targetEXE: string,
  installationPath: string,
) {
  if (process.platform !== 'win32') return;
  const shortcutPath = getShortcutPath(appDataPath);
  if (
    existsSync(shortcutPath) &&
    // 書き直すと、利用者が付けた引数やアイコンが失われる
    (pointsTo(shortcutPath, targetEXE) ||
      !isCreatedByApm(shortcutPath, installationPath))
  )
    return;
  shell.writeShortcutLink(shortcutPath, {
    target: targetEXE,
    cwd: path.dirname(targetEXE),
  });
}

/**
 * Remove the shortcut from the Start menu if apm created it
 * @param {string} appDataPath - The path to AppData
 * @param {string} installationPath - The installation path saved in the config
 */
export function removeAviUtlShortcut(
  appDataPath: string,
  installationPath: string,
) {
  if (process.platform !== 'win32') return;
  const shortcutPath = getShortcutPath(appDataPath);
  if (
    existsSync(shortcutPath) &&
    isCreatedByApm(shortcutPath, installationPath)
  )
    unlinkSync(shortcutPath);
}

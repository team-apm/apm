import { app } from 'electron';
import log from 'electron-log/main';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { getConfig } from './Config';
import { removeAviUtlShortcut, removeFormerApmShortcut } from './shortcut';

/**
 * Runs Squirrel's `Update.exe` with the given arguments.
 * @param {string[]} args - Arguments passed to Update.exe.
 */
function runUpdateExe(args: string[]) {
  const updateExe = path.resolve(
    path.dirname(process.execPath),
    '..',
    'Update.exe',
  );
  spawn(updateExe, args, { detached: true }).on('close', () => app.quit());
}

/**
 * Runs a cleanup without letting its failure stop Update.exe from running.
 * @param {() => void} cleanUp - The cleanup to run.
 */
function tryCleanUp(cleanUp: () => void) {
  try {
    cleanUp();
  } catch (e) {
    log.error(e);
  }
}

/**
 * Handles the Squirrel.Windows startup events.
 * @param {string} appDataPath - The path to AppData.
 * @returns {boolean} Whether a Squirrel event was handled (the app should quit).
 */
export function handleSquirrelEvent(appDataPath: string): boolean {
  if (process.platform !== 'win32') return false;

  const target = path.basename(process.execPath);
  switch (process.argv[1]) {
    case '--squirrel-install':
    case '--squirrel-updated':
      tryCleanUp(() => removeFormerApmShortcut(appDataPath));
      runUpdateExe([`--createShortcut=${target}`]);
      return true;
    case '--squirrel-uninstall':
      // config.json や AviUtl.lnk が壊れていて読めなくても、apm 自身の
      // ショートカットの削除は止めない
      tryCleanUp(() =>
        removeAviUtlShortcut(appDataPath, getConfig().getInstallationPath()),
      );
      tryCleanUp(() => removeFormerApmShortcut(appDataPath));
      runUpdateExe([`--removeShortcut=${target}`]);
      return true;
    case '--squirrel-obsolete':
      app.quit();
      return true;
    default:
      return false;
  }
}

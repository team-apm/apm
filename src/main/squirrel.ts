import { app } from 'electron';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { removeAviUtlShortcut } from './shortcut';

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
      runUpdateExe([`--createShortcut=${target}`]);
      return true;
    case '--squirrel-uninstall':
      removeAviUtlShortcut(appDataPath);
      runUpdateExe([`--removeShortcut=${target}`]);
      return true;
    case '--squirrel-obsolete':
      app.quit();
      return true;
    default:
      return false;
  }
}

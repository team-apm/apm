import type { BrowserWindow, DownloadItem } from 'electron';
import { download } from 'electron-dl';
import { ensureDir, mkdtemp, readFile, writeFile } from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { downloadFile } from './services/download';

const mocks = vi.hoisted(() => ({ userDataDir: { value: '' } }));
vi.mock('electron', () => ({
  app: { getPath: () => mocks.userDataDir.value },
  BrowserWindow: class {},
}));
vi.mock('electron-dl', () => ({
  download: vi.fn(),
  CancelError: class extends Error {},
}));
vi.mock('electron-log/main', () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

it(
  'downloadFile を同じ保存先へ並行して呼ぶのを繰り返し、失敗を数える',
  { timeout: 300_000 },
  async () => {
    vi.mocked(download).mockImplementation(async (_win, _url, opt) => {
      await new Promise((r) => setTimeout(r, 5));
      await ensureDir(opt!.directory!);
      await writeFile(
        path.join(opt!.directory!, opt!.filename!),
        'x'.repeat(1000),
      );
      return {} as DownloadItem;
    });
    const results: Record<
      number,
      { failed: number; codes: Record<string, number> }
    > = {};
    for (const width of [2, 4, 8]) {
      let failed = 0;
      const codes: Record<string, number> = {};
      for (let r = 0; r < 100; r++) {
        mocks.userDataDir.value = await mkdtemp(
          path.join(os.tmpdir(), 'repro-dl-'),
        );
        const settled = await Promise.allSettled(
          Array.from({ length: width }, () =>
            downloadFile({} as BrowserWindow, 'https://example.com/list.json', {
              subDir: 'package',
            }),
          ),
        );
        const errs = settled.filter((s) => s.status === 'rejected');
        if (errs.length) failed++;
        for (const e of errs) {
          const code =
            ((e as PromiseRejectedResult).reason as NodeJS.ErrnoException)
              .code ?? 'other';
          codes[code] = (codes[code] ?? 0) + 1;
        }
        if (!errs.length) {
          const ok = settled[0] as PromiseFulfilledResult<string>;
          expect(await readFile(ok.value, 'utf8')).toBe('x'.repeat(1000));
        }
      }
      results[width] = { failed, codes };
    }
    console.log(
      `[repro] ${process.platform} downloadFile ${JSON.stringify(results)}`,
    );
  },
);

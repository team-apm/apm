import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Core } from 'apm-schema';
import log from 'electron-log/renderer';
import { useSyncExternalStore, type JSX } from 'react';
import { Dropdown, Spinner } from 'react-bootstrap';
import { releaseLabel } from '../../../shared/coreVersionText';
import { useTRPC } from '../../trpc';
import {
  getInstallationPath,
  subscribeInstallationPath,
} from '../installationPath';
import { installFailureMessage } from '../installResultMessages';
import { invalidatePackages } from '../invalidate';
import { usePhase } from '../usePhase';

export type ProgramRowProps = {
  program: 'aviutl' | 'exedit';
  label: string;
  iconClass: string;
  buttonRoundedClass: string;
};

/**
 * A row of the AviUtl tab showing the installed version and the version
 * dropdown of AviUtl / 拡張編集.
 * 旧 core.ts の displayInstalledVersion(表示部分)+ setCoreVersions +
 * installProgram(ボタン表示部分)に相当する。計算は tRPC 経由で main プロセス。
 * 他コンポーネントが invalidateCore でキャッシュを古い扱いにすると取り直す。
 * @param {ProgramRowProps} props - Props.
 * @returns {JSX.Element} The rendered component.
 */
function ProgramRow({
  program,
  label,
  iconClass,
  buttonRoundedClass,
}: ProgramRowProps) {
  const installationPath = useSyncExternalStore(
    subscribeInstallationPath,
    getInstallationPath,
  );
  const { phase, start, finish } = usePhase();

  // 待機中のボタンはキャレットだけになり、読み上げ名が空になる。文字を出すと
  // 列の幅が変わって行の整列が崩れるため、見た目は変えずに名前だけを与える。
  // 状態メッセージを出している間は付けない — aria-label は要素の文字を上書きするので、
  // 「インストール完了」が読み上げから消えてしまう
  const idleName = phase.kind === 'idle' ? `${label}をインストール` : undefined;

  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const coreInfoQuery = useQuery(trpc.core.getCoreInfo.queryOptions());
  const installedTextsQuery = useQuery(
    trpc.core.getInstalledVersionTexts.queryOptions(installationPath, {
      enabled: installationPath !== '',
    }),
  );
  const installProgram = useMutation(
    trpc.core.installProgram.mutationOptions(),
  );

  // tRPC の Serialize 型はプロパティを optional 化するため元の型に戻す
  const coreInfo = (coreInfoQuery.data ?? null) as Core | null;
  const releases = coreInfo?.[program]?.releases ?? [];
  const latestVersion = coreInfo?.[program]?.latestVersion ?? '';
  const installedText = installedTextsQuery.data?.[program] ?? '';

  const onInstall = async (version: string) => {
    if (phase.kind === 'loading') return;
    start();

    if (!installationPath) {
      finish('インストール先フォルダを指定してください。', 'danger');
      return;
    }

    let result: Awaited<ReturnType<typeof installProgram.mutateAsync>>;
    try {
      result = await installProgram.mutateAsync({
        program,
        version,
        installationPath,
      });
    } catch (e) {
      log.error(`Failed to install ${program} ${version}.`, e);
      finish('エラーが発生しました。', 'danger');
      return;
    }

    if (result !== 'success') {
      finish(installFailureMessage(result).message, 'danger');
      return;
    }

    await queryClient.invalidateQueries(
      trpc.core.getInstalledVersionTexts.pathFilter(),
    );
    // パッケージ一覧・日付表示・ニコニ・コモンズ ID 一覧を再描画する
    // (旧 setPackagesList 相当)
    invalidatePackages();
    finish('インストール完了', 'success');
  };

  return (
    <>
      <div className="d-flex align-items-center flex-grow-1">
        <i className={`bi ${iconClass} me-3`}></i> {label}
      </div>
      <div>
        <span id={`${program}-installed-version`}>{installedText}</span>
        <Dropdown align="end" className="d-inline-block">
          <Dropdown.Toggle
            variant={phase.kind === 'message' ? phase.color : 'primary'}
            className={buttonRoundedClass}
            id={`install-${program}`}
            disabled={phase.kind === 'loading'}
            aria-label={idleName}
            title={idleName}
          >
            {phase.kind === 'loading' ? (
              <>
                <Spinner
                  as="span"
                  animation="border"
                  size="sm"
                  role="status"
                  aria-hidden="true"
                />
                <span className="visually-hidden">Loading...</span>
              </>
            ) : phase.kind === 'message' ? (
              phase.message
            ) : (
              ''
            )}
          </Dropdown.Toggle>
          <Dropdown.Menu id={`${program}-version-select`}>
            {releases.map((release) => (
              <Dropdown.Item
                key={release.version}
                onClick={() => void onInstall(release.version)}
              >
                {releaseLabel(release.version, latestVersion)}
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown>
      </div>
    </>
  );
}

export default ProgramRow;

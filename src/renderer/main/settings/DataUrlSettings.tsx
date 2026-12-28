import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import log from 'electron-log/renderer';
import { type JSX, useState } from 'react';
import { Button, Col, Form, Row, Spinner } from 'react-bootstrap';
import { useTRPC } from '../../trpc';
import { getInstallationPath } from '../installationPath';
import { runPackagesListCheck } from '../packages/packagesListCheck';
import { usePhase } from '../usePhase';

/**
 * The data files URL settings form (データ取得先・追加データ取得先).
 * @returns {JSX.Element} The rendered component.
 */
function DataUrlSettings() {
  const trpc = useTRPC();
  const { data } = useQuery(trpc.settings.getDataUrls.queryOptions());
  const [mainUrl, setMainUrl] = useState<string | null>(null);
  const [extraUrls, setExtraUrls] = useState<string | null>(null);
  const { phase, start, finish, reset } = usePhase();

  const setDataUrls = useMutation(trpc.settings.setDataUrls.mutationOptions());
  const refreshList = useMutation(trpc.packages.refreshList.mutationOptions());
  const openDialog = useMutation(trpc.openDialog.mutationOptions());
  const queryClient = useQueryClient();

  const mainValue = mainUrl ?? data?.main ?? '';
  const extraValue = extraUrls ?? data?.extra ?? '';

  const onSet = async () => {
    start();
    try {
      const result = await setDataUrls.mutateAsync({
        mainUrl: mainValue,
        extraDataUrls: extraValue,
      });
      // 未承認オリジンの確認ダイアログでキャンセルされたときは保存されて
      // いないので、成功でも失敗でもなく入力へ戻る
      if (result.canceled) {
        reset();
        return;
      }
      setMainUrl(result.mainUrl);
      for (const message of result.errors) {
        await openDialog.mutateAsync({
          title: 'エラー',
          message,
          type: 'error',
        });
      }
      if (result.errors.length === 0) {
        await queryClient.invalidateQueries(
          trpc.settings.getDataUrls.pathFilter(),
        );
        const allDownloaded = await runPackagesListCheck(() =>
          refreshList.mutateAsync(getInstallationPath()),
        );
        if (allDownloaded) finish('設定完了', 'success');
        else finish('保存しました。取得できないデータがあります', 'danger');
      } else {
        finish('エラーが発生しました。', 'danger');
      }
    } catch (e) {
      log.error('Failed to set the data URLs.', e);
      finish('エラーが発生しました。', 'danger');
    }
  };

  return (
    <>
      <Row className="mb-3">
        <Form.Label htmlFor="data-url" column sm={3}>
          データ取得先
        </Form.Label>
        <Col sm={6}>
          <Form.Control
            id="data-url"
            type="text"
            placeholder="空白でデフォルト"
            aria-label="Data URL"
            value={mainValue}
            onChange={(e) => setMainUrl(e.target.value)}
          />
        </Col>
        <Col sm={3}>
          <Button
            variant={phase.kind === 'message' ? phase.color : 'primary'}
            className="w-100"
            id="set-data-url"
            disabled={phase.kind === 'loading'}
            onClick={onSet}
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
              '設定'
            )}
          </Button>
        </Col>
      </Row>
      <Row className="mb-3">
        <Form.Label htmlFor="extra-data-url" column sm={3}>
          追加データ取得先
        </Form.Label>
        <Col sm={6}>
          <Form.Control
            as="textarea"
            id="extra-data-url"
            placeholder="例: https://example.com/packages.json"
            aria-label="Extra Data URL"
            value={extraValue}
            onChange={(e) => setExtraUrls(e.target.value)}
          />
        </Col>
        <Col sm={3}></Col>
      </Row>
    </>
  );
}

export default DataUrlSettings;

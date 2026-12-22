import MonacoEditor, {
  BeforeMount,
  loader,
  OnMount,
} from '@monaco-editor/react';
import { useMutation } from '@tanstack/react-query';
import { Packages } from 'apm-schema';
import schema from 'apm-schema/v3/schema/packages.json';
import log from 'electron-log/renderer';
// Type-only import to avoid bundling the entire monaco-editor package
// (enforced by @typescript-eslint/no-restricted-imports). The runtime editor
// is NOT loaded from a CDN (the CSP does not allow it): @monaco-editor/loader
// loads the AMD build that the monacoAssets plugin bundles next to index.html.
// Enum values must be taken from the `monaco` instance passed to onMount.
import type { editor } from 'monaco-editor';
import React, { useRef } from 'react';
import { Button, Col, Spinner } from 'react-bootstrap';
import { useTRPC, useTRPCClient } from '../trpc';
import {
  shouldLoadEditorPackages,
  type EditorBinding,
} from './editorPackagesBinding';
import {
  getInstallationPath,
  subscribeInstallationPath,
} from './installationPath';
import { runPackagesListCheck } from './packages/packagesListCheck';
import { usePhase } from './usePhase';

// beforeMount / onMount が渡してくるのは window.monaco そのもの。一方
// @monaco-editor/react の Monaco 型は 'monaco-editor/esm/vs/editor/editor.api'
// を型 import しており、monaco-editor 0.56 の exports マップ
// ("./*": "./esm/vs/*.js")がこのパスを esm/vs/esm/vs/... へ写像するため解決
// できない。skipLibCheck が失敗を隠すので any に劣化し、コールバック引数が
// 暗黙 any になって noImplicitAny で落ちる。
// 解決できる方("." の exports)の型を実体として使い、境界で一度だけ被せる。
// editor.api を paths で直接指させないのは、language 系(json 等)が 0.55 で
// index 側へ移っており editor.api では表現できないため
type Monaco = typeof import('monaco-editor');

const placeholderStr = `
ここに書いたパッケージデータは AviUtl フォルダ内の editorPackages.json に保存されます。
apm-data へ登録しなくても、自分の環境にだけパッケージを追加できます(ローカルリポジトリ)。
apm-data (https://github.com/team-apm/apm-data) へ投稿する前の動作確認にも使えます。
\t
下の例のように、全体を[]で囲む必要があります。
[
  {
    "id": "AiosCiao/VSThost4aviutl",
    "name": "VSTホストプラグイン＋α",
    ...
  },
  {
    "id": "amate/InputPipePlugin",
    "name": "InputPipePlugin",
    ...
  },
  ...
]
\t
ショートカットキーは Visual Studio Code と同様です。
Ctrl+Space: サジェスト, Shift+Alt+F: フォーマット など
`;

/**
 *  Displays placeholder text when the editor is empty.
 */
class PlaceholderContentWidget {
  static ID = 'editor.widget.placeholderHint';
  placeholder: string;
  editor: editor.IStandaloneCodeEditor;
  positionPreference: editor.ContentWidgetPositionPreference;
  // getDomNode() で初めて生成する
  domNode?: HTMLElement;

  /**
   * @param {string} placeholder - placeholder text
   * @param {editor.IStandaloneCodeEditor} editor - monaco editor
   * @param {editor.ContentWidgetPositionPreference} positionPreference - EXACT position preference
   */
  constructor(
    placeholder: string,
    editor: editor.IStandaloneCodeEditor,
    positionPreference: editor.ContentWidgetPositionPreference,
  ) {
    this.placeholder = placeholder;
    this.editor = editor;
    this.positionPreference = positionPreference;
    editor.onDidChangeModelContent(() => this.onDidChangeModelContent());
    this.onDidChangeModelContent();
  }

  /**
   * onDidChangeModelContent
   */
  onDidChangeModelContent() {
    if (this.editor.getValue() === '') {
      this.editor.addContentWidget(this);
    } else {
      this.editor.removeContentWidget(this);
    }
  }

  /**
   * getId
   * @returns {string} id
   */
  getId(): string {
    return PlaceholderContentWidget.ID;
  }

  /**
   * getDomNode
   * @returns {HTMLElement} DomElement of Placeholder
   */
  getDomNode(): HTMLElement {
    if (!this.domNode) {
      const domNode = document.createElement('div');
      this.placeholder.split('\n').map((s) => {
        const spanElm = document.createElement('div');
        spanElm.textContent = s;
        domNode.appendChild(spanElm);
      });

      domNode.style.whiteSpace = 'pre-wrap';
      domNode.style.width = 'max-content';
      domNode.style.pointerEvents = 'none';
      domNode.style.fontStyle = 'italic';
      this.editor.applyFontInfo(domNode);
      this.domNode = domNode;
    }

    return this.domNode;
  }

  /**
   * getPosition
   * @returns {object} position
   */
  getPosition(): {
    position: { lineNumber: number; column: number };
    preference: editor.ContentWidgetPositionPreference[];
  } {
    return {
      position: { lineNumber: 1, column: 1 },
      preference: [this.positionPreference],
    };
  }

  /**
   * dispose
   */
  dispose() {
    this.editor.removeContentWidget(this);
  }
}

// null ではなく undefined なのは型に合わせるためで、Monaco 側は
// `MonacoEnvironment?.…` と truthy 判定でしか見ないので両者は同値
self.MonacoEnvironment = undefined;

// Monaco は loader のデフォルト(cdn.jsdelivr.net)ではなく、monacoAssets
// プラグインが index.html と同じ階層へ同梱する AMD ビルドから読み込む
// (CSP から CDN 許可を外すため。vite.plugins.config.ts)。
// dev サーバも同じ `/vs` で引けるよう middleware を持たせてあるので、
// 基準 URL は dev・パッケージ版とも index.html の位置でよい
loader.config({
  paths: { vs: new URL('vs', window.location.href).toString() },
});

/**
 *  A small code editor for apm-data, with validation against apm-schema.
 * SettingsTab の「追加テキストデータ」行に、エディタ列と保存ボタン列を
 * 描画する(旧 lib/buttonTransition によるボタンフロー込み)。
 * @returns {React.ReactElement} React component
 */
export const MonacoEditorRenderer: React.FC = () => {
  const modelUri = 'a://b/c.json';

  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const bindingRef = useRef<EditorBinding | null>(null);
  const loadEditorPackagesRef = useRef<() => Promise<void>>(async () => {});
  const save = usePhase();
  const trpc = useTRPC();
  const trpcClient = useTRPCClient();
  const setEditorPackagesMutation = useMutation(
    trpc.packages.setEditorPackages.mutationOptions(),
  );

  const saveEditorData = async () => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;

    save.start();

    // 全体を囲うのは、途中で投げると phase が loading のまま残り、
    // 保存ボタンが二度と押せなくなるため(usePhase の復帰タイマーは
    // finish 系でしか張られない)。JSON の構文エラーと同じ 'エラー' に
    // 寄せるのは、ユーザーから見ればどちらも「保存できなかった」ため
    try {
      // getAction / getModel が null を返すのはエディタ破棄後。ここは
      // 直前に editor の生存を確かめているので必ず取れる
      await editor.getAction('editor.action.formatDocument')!.run();
      let error =
        monaco.editor
          .getModelMarkers({})
          .filter(
            (m) =>
              m.severity === monaco.MarkerSeverity.Warning ||
              m.severity === monaco.MarkerSeverity.Error,
          ).length > 0;

      let json;
      try {
        json = JSON.parse(editor.getValue());
      } catch {
        // ここだけログしない。編集途中の不正な JSON は想定内の入力状態で、
        // エディタが既にマーカーで指している。ログに出すと、保存を押すたびに
        // 本物の失敗と同じ体裁の行が積まれて切り分けの邪魔になる
        error = true;
      }
      if (error) {
        save.finish('エラー', 'danger');
        return;
      }

      // editorPackages.json の読み書きは main プロセス側
      // (src/main/services/packages.ts)。保存先を今のインストール先にしないのは、
      // 編集中に切り替わると前のフォルダの内容で新しいフォルダを上書きするため
      const installationPath =
        bindingRef.current?.installationPath ?? getInstallationPath();
      await setEditorPackagesMutation.mutateAsync({
        installationPath,
        packages: json as Packages['packages'],
      });
      bindingRef.current = { installationPath, syncedText: editor.getValue() };
      // 一覧データの再取得(旧 checkPackagesList)。設定タブの更新ボタンと
      // 実行状態を共有する
      void runPackagesListCheck(() =>
        trpcClient.packages.refreshList.mutate(getInstallationPath()),
      );
      save.finish('保存完了', 'success');
      void loadEditorPackagesRef.current();
    } catch (e) {
      log.error('Failed to save the extra packages.', e);
      save.finish('エラー', 'danger');
    }
  };
  // Ctrl+S のコマンド登録は onMount で 1 回だけ行うため、最新の実装を
  // ref 経由で参照する
  const saveEditorDataRef = useRef(saveEditorData);
  saveEditorDataRef.current = saveEditorData;

  const editorWillMount: BeforeMount = (monacoInstance) => {
    const monaco = monacoInstance as unknown as Monaco;
    // 0.55 で languages.json はトップレベルの json へ移った。AMD の
    // editor.main が互換のため languages.json も再付与しているので実行時は
    // どちらでも動くが、型が付いているのは新しい方だけ
    monaco.json.jsonDefaults.setDiagnosticsOptions({
      validate: true,
      schemas: [
        {
          uri: 'http://d/e-schema.json',
          fileMatch: [modelUri],
          schema: schema.properties.packages,
        },
      ],
    });
  };

  const editorDidMount: OnMount = (editor, monacoInstance) => {
    const monaco = monacoInstance as unknown as Monaco;
    editorRef.current = editor;
    monacoRef.current = monaco;
    editor.getModel()!.updateOptions({ tabSize: 2 });
    new PlaceholderContentWidget(
      placeholderStr,
      editor,
      monaco.editor.ContentWidgetPositionPreference.EXACT,
    );
    // インストール先は起動フロー(startup.ts)が後から設定し、AviUtl タブで
    // 切り替えられもするため、ストアを購読して変わるたびに読み直す(読み込み失敗を
    // 無視するのは旧実装と同じ)。ストアの購読なら解除もできる —
    // window へ登録していた旧実装は解除しておらず、エディタが作り直されると
    // 多重登録になっていた
    const loadEditorPackages = async () => {
      const installationPath = getInstallationPath();
      const textBefore = editor.getValue();
      if (
        !shouldLoadEditorPackages(
          bindingRef.current,
          installationPath,
          textBefore,
        )
      )
        return;
      // 読めなかったときも空にする。前のインストール先の内容を残すと、保存で
      // それを新しいインストール先へ書いてしまう
      let text = '';
      try {
        const packages = (await trpcClient.packages.getEditorPackages.query(
          installationPath,
        )) as Packages['packages'];
        if (packages.length > 0) text = JSON.stringify(packages);
      } catch {
        // ここだけログしない。パッケージ一覧をまだ取得していないプロファイルでは
        // getEditorPackages が必ず 'The version file does not exist.' で throw する
        // (e2e/monaco.spec.ts が実測で押さえている)。本物の失敗と区別できないので、
        // 区別できるようにしてからログする
      }
      // 待つ間にインストール先が変わるか入力があれば、結果を捨てる。前者は
      // 古い内容を新しいインストール先に結びつけてしまい、後者は入力を消す
      if (
        getInstallationPath() !== installationPath ||
        editor.getValue() !== textBefore
      )
        return;
      editor.setValue(text);
      if (text) await editor.getAction('editor.action.formatDocument')!.run();
      bindingRef.current = { installationPath, syncedText: editor.getValue() };
    };
    loadEditorPackagesRef.current = loadEditorPackages;
    void loadEditorPackages();
    const unsubscribe = subscribeInstallationPath(
      () => void loadEditorPackages(),
    );
    editor.onDidDispose(() => unsubscribe());

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      void saveEditorDataRef.current();
    });
  };

  const saveColor =
    save.phase.kind === 'message' ? save.phase.color : 'primary';

  return (
    <>
      <Col sm={9}>
        <div id="container" className="border rounded">
          <MonacoEditor
            height="50vh"
            defaultLanguage="json"
            path={modelUri}
            beforeMount={editorWillMount}
            onMount={editorDidMount}
          />
        </div>
      </Col>
      <Col sm={3}>
        <Button
          variant={saveColor}
          className="w-100"
          id="save-editor-data"
          disabled={save.phase.kind === 'loading'}
          onClick={() => void saveEditorData()}
        >
          {save.phase.kind === 'loading' ? (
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
          ) : save.phase.kind === 'message' ? (
            save.phase.message
          ) : (
            '保存 (Ctrl + S)'
          )}
        </Button>
      </Col>
    </>
  );
};

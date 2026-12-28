import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, type JSX } from 'react';
import { Nav, Tab } from 'react-bootstrap';
import { useTRPC, useTRPCClient } from '../trpc';
import AviutlTab from './aviutl/AviutlTab';
import NicommonsTab from './nicommons/NicommonsTab';
import OthersTab from './others/OthersTab';
import PackagesTab from './packages/PackagesTab';
import SettingsTab from './settings/SettingsTab';
import { runStartupFlow } from './startup';

/**
 * Runs the startup flow (migration → 設定初期化 → インストール先確定)once
 * after the first mount. 描画はしない。
 * @returns {null} Nothing to render.
 */
function Startup(): null {
  const trpcClient = useTRPCClient();
  const started = useRef(false);
  useEffect(() => {
    // React のマウントより後に開始すれば十分で、完了は待たない
    // (各コンポーネントは installationPath ストアと react-query の取り直しで追従する)
    if (started.current) return;
    started.current = true;
    void runStartupFlow(trpcClient);
  }, [trpcClient]);
  return null;
}

/**
 * The app name shown in the title bar.
 * @returns {JSX.Element} The rendered component.
 */
function TitleBarAppName(): JSX.Element {
  const trpc = useTRPC();
  const { data: appName } = useQuery(trpc.getAppName.queryOptions());
  return (
    <div className="title-bar app-name d-flex justify-content-center align-items-center text-muted">
      {appName}
    </div>
  );
}

const TABS: { id: string; label: string; pane: JSX.Element }[] = [
  { id: 'aviutl', label: 'AviUtl', pane: <AviutlTab /> },
  { id: 'packages', label: 'プラグイン&スクリプト', pane: <PackagesTab /> },
  { id: 'nicommons', label: 'ニコニ・コモンズID', pane: <NicommonsTab /> },
  { id: 'settings', label: '設定', pane: <SettingsTab /> },
  { id: 'others', label: 'その他', pane: <OthersTab /> },
];

/**
 * The shell of the main window: the title bar, the tab nav, and the five
 * tab panes (旧 index.html の body 直下の構造)。
 * タブ切り替えは react-bootstrap の Tab(旧 Bootstrap の data API は廃止。
 * About 窓に続く react-bootstrap の採用)。pane は非アクティブでも
 * マウントしたままにする(旧実装の display:none と同じ。クエリや
 * ストアの購読を生かすため)。
 * @returns {JSX.Element} The rendered component.
 */
function App(): JSX.Element {
  return (
    <Tab.Container defaultActiveKey="aviutl">
      <Startup />
      <nav className="bg-body-tertiary draggable">
        <TitleBarAppName />
        <Nav variant="tabs" id="nav-tab">
          {TABS.map((tab) => (
            <Nav.Link
              key={tab.id}
              as="button"
              type="button"
              eventKey={tab.id}
              id={`${tab.id}-tab`}
              className="non-draggable"
            >
              {tab.label}
            </Nav.Link>
          ))}
        </Nav>
      </nav>

      <Tab.Content as="main" id="nav-tabContent">
        {TABS.map((tab) => (
          // id は react-bootstrap が useId 由来のものへ実行時に差し替えるため
          // CSS からは掴めない(react-aria…-tabpane-packages になる)。
          // ペインを指すセレクタは className で持つ
          <Tab.Pane
            key={tab.id}
            as="section"
            eventKey={tab.id}
            className={`pane-${tab.id}`}
          >
            {tab.pane}
          </Tab.Pane>
        ))}
      </Tab.Content>
    </Tab.Container>
  );
}

export default App;

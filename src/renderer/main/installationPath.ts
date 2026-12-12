import { createStore } from './createStore';

// インストール先のモジュールストア。旧実装は #installation-path(readonly
// input)の value を単一ソースにし DOM 経由で共有していたが、preload の
// 初期化フロー移設に伴い DOM から独立させた。React からは
// useSyncExternalStore(subscribeInstallationPath, getInstallationPath) で購読する。
export const {
  get: getInstallationPath,
  set: setInstallationPath,
  subscribe: subscribeInstallationPath,
} = createStore('');

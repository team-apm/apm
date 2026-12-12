import { Packages } from 'apm-schema';
import type { InstallationStatus } from '../shared/packageDisplay';

/**
 * パッケージの定義(info)と、検出した type。getPackages が返す段階。
 */
export type PackageDefinition = {
  id: string;
  info: Packages['packages'][number];
  type: string[];
};

/**
 * インストール先での状態(installationStatus / version)を解決した段階。
 * resolveInstallationStatus が返す。
 */
export type ResolvedPackage = PackageDefinition & {
  installationStatus: InstallationStatus;
  version?: string;
};

/**
 * パッケージの定義と、あるインストール先での現在の状態を束ねた型。
 * getPackagesWithStatus が返す段階(doNotInstall / detached まで計算済み)。
 * 段階ごとに型を分けるのは、全部 optional の 1 つの型だと、埋まっているはずの
 * 値まで毎回 undefined を確かめることになるため。
 */
export type PackageState = ResolvedPackage & {
  detached?: PackageState[];
  doNotInstall?: boolean;
};

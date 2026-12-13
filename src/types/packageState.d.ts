import type { InstallationStatus } from '../shared/packageDisplay';
import type { PackageId } from '../shared/packageId';
import type { VerifiedPackageInfo } from '../shared/parse/packagesFile';

/**
 * パッケージの定義(info)と、検出した type。getPackages が返す段階。
 */
export type PackageDefinition = {
  id: PackageId;
  info: VerifiedPackageInfo;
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
  /**
   * doNotInstall の理由のうち「依存が満たせない」もの。dependencies の
   * 要素(or は `a|b` のまま)で、満たせないグループだけが入る。
   * 競合が理由のときは空になる。
   */
  unmetDependencies?: string[];
  /**
   * doNotInstall の理由のうち「競合相手が導入済み」のもの。conflicts の
   * 要素(and は `a&b` のまま)で、実際に成立しているものだけが入る。
   */
  conflictingWith?: string[];
};

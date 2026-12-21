// 依存の固定が AGENTS.md「既知の固定と理由」の表と 3 つの設定ファイルで揃っているかを確かめる。yarn lint から呼ぶ。
// 設定ファイルを 1 つの元から生成しないのは、dependabot・ncu・merge-gate で止め方が違い、元の形式を決めると生成器の方が大きくなるため
import { readFileSync } from 'node:fs';

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const pkg = JSON.parse(read('package.json'));
const packages = Object.keys({
  ...pkg.dependencies,
  ...pkg.devDependencies,
  ...pkg.resolutions,
});

// shortcut: YAML パーサを入れず、npm の節の `- dependency-name: '…'` と groups の `- '…'` を正規表現で拾う。書式を変えたらここも直す
const npmSection = read('.github/dependabot.yml').split(
  /^\s+- package-ecosystem: /m,
)[1];
const dependabotIgnore = [
  ...npmSection.matchAll(/dependency-name: '([^']+)'/g),
].map((m) => m[1]);
const dependabotGroups = [...npmSection.matchAll(/^\s+- '([^']+)'$/gm)].map(
  (m) => m[1],
);
const ncuReject = JSON.parse(read('.ncurc.json')).reject;
// merge-gate は前方一致で見るので、`@electron-forge/` は `@electron-forge/*` と同じ意味になる
const mergeGatePinned = JSON.parse(
  read('.github/merge-policy.json'),
).dependabot.pinned.map((name) => (name.endsWith('/') ? `${name}*` : name));

const section = /## 既知の固定と理由[^\n]*\n([\s\S]*?)\n## /.exec(
  read('AGENTS.md'),
)[1];
const rows = section
  .split('\n')
  .filter((l) => /^\| `/.test(l))
  .map((l) => {
    const [, names, how] = l.split('|');
    return { names: [...names.matchAll(/`([^`]+)`/g)].map((m) => m[1]), how };
  });
const agentsTable = rows.flatMap((r) => r.names);

const matches = (pattern, name) =>
  new RegExp(
    `^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`,
  ).test(name);

const errors = [];
if (/^\s+ignore:\s*$/m.test(npmSection) && dependabotIgnore.length === 0)
  errors.push(
    '.github/dependabot.yml の ignore が空になっている。止める依存が無くなったら ignore: のキーごと消す',
  );
for (const [where, names] of [
  ['.github/dependabot.yml の ignore', dependabotIgnore],
  ['.github/dependabot.yml の groups', dependabotGroups],
  ['.ncurc.json の reject', ncuReject],
  ['.github/merge-policy.json の dependabot.pinned', mergeGatePinned],
  ['AGENTS.md「既知の固定と理由」の表', agentsTable],
]) {
  for (const name of names)
    if (!packages.some((p) => matches(name, p)))
      errors.push(`${where}: ${name} は package.json のどの依存にも当たらない`);
}

const pinned = new Set([...dependabotIgnore, ...ncuReject, ...mergeGatePinned]);
for (const name of pinned)
  if (!agentsTable.includes(name))
    errors.push(
      `${name} を止めているが、AGENTS.md「既知の固定と理由」の表に理由が無い`,
    );
for (const name of agentsTable)
  if (!pinned.has(name))
    errors.push(
      `AGENTS.md「既知の固定と理由」の表にある ${name} を、どの設定ファイルも止めていない`,
    );

// 「止め方」の列に道具の名前があるかと、その道具の設定に依存の名前があるかを、行ごとに突き合わせる
for (const [tool, names] of [
  ['dependabot', dependabotIgnore],
  ['ncu', ncuReject],
  ['merge-gate', mergeGatePinned],
])
  for (const { names: rowNames, how } of rows)
    for (const name of rowNames)
      if (how.includes(tool) !== names.includes(name))
        errors.push(
          how.includes(tool)
            ? `AGENTS.md の表は ${name} を ${tool} で止めると書いているが、${tool} の設定に無い`
            : `${tool} の設定は ${name} を止めているが、AGENTS.md の表の「止め方」に ${tool} が無い`,
        );

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(
  `依存の固定 ${pinned.size} 件が AGENTS.md と設定ファイルで揃っている`,
);

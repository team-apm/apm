// PR をメンテナの判断が要るかどうかで分ける。基準は .github/merge-policy.json。
// CI(merge-gate.yml)から呼ぶ。依存を持たないのは、yarn install 前に走らせて速く返すため
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 引用符で囲んだリテラル単位で拾うと、JSX のテキスト・複数行のテンプレート・HTML を見落とすので、日本語の連なりを数える
const JAPANESE_RUN = /[々぀-ヿ一-鿿、。「」（）！？]+/g;
const COMMENT_LINE = /^\s*(\/\/|\/?\*|<!--)/;
const TRAILING_COMMENT = /\s\/\/.*$/;
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const TEST_CASE = /^\s*(it|test|describe)(\.\w+)*\(/;
const WEAKENED_TEST = /\.(skip|only|skipIf|runIf|todo|fails)\b/;
const VERSION_LINE = /^\s+"[@\w./-]+": "[\^~]?\d[^"]*",?$/;

/**
 * Parses `git diff --unified=0` output into added and removed lines per file.
 * @param {string} diff - The diff text.
 * @returns {{ path: string, added: string[], removed: string[] }[]} The files.
 */
export function parseDiff(diff) {
  const files = [];
  let file;
  for (const line of diff.split('\n')) {
    const header = /^diff --git a\/(.+) b\/(.+)$/.exec(line);
    if (!header && line.startsWith('diff --git ')) {
      throw new Error(`Unparsable diff header: ${line}`);
    }
    if (header) {
      file = { path: header[2], added: [], removed: [] };
      files.push(file);
    } else if (!file || /^(\+\+\+|---) /.test(line)) {
      continue;
    } else if (line.startsWith('+')) {
      file.added.push(line.slice(1));
    } else if (line.startsWith('-')) {
      file.removed.push(line.slice(1));
    }
  }
  return files;
}

// 集合で比べる: 重複した文言を表の 1 か所にまとめる変更を、文言の変更と見なさないため
const japaneseRuns = (lines) =>
  new Set(
    lines
      .filter((l) => !COMMENT_LINE.test(l))
      .flatMap(
        (l) => l.replace(TRAILING_COMMENT, '').match(JAPANESE_RUN) ?? [],
      ),
  );

/**
 * Decides whether a pull request needs the maintainer's judgment.
 * @param {{ title: string, author: string, files: { path: string, added: string[], removed: string[] }[] }} pr - The pull request.
 * @param {object} policy - The parsed .github/merge-policy.json.
 * @returns {{ verdict: 'auto-ok' | 'needs-maintainer', reasons: string[] }} The verdict and why.
 */
export function classify(pr, policy) {
  const reasons = [];
  const isDependabot = pr.author === policy.dependabot.author;
  const type = /^(\w+)(\([^)]*\))?(!)?:/.exec(pr.title);

  if (isDependabot) {
    if (!new RegExp(policy.dependabot.autoTitle).test(pr.title))
      reasons.push('dependabot の major か、グループ外の更新');
    const touched = pr.files
      .filter((f) => f.path === 'package.json')
      .flatMap((f) => [...f.added, ...f.removed]);
    const pinned = policy.dependabot.pinned.filter((name) =>
      touched.some((l) => l.includes(`"${name}`)),
    );
    if (pinned.length > 0)
      reasons.push(
        `AGENTS.md「既知の固定」の依存に触れる: ${pinned.join(', ')}`,
      );
    // dependabot のブランチに後から積んだコミット(scripts や resolutions の変更)を免除しないため
    const other = touched.filter(
      (l) => l.trim() !== '' && !VERSION_LINE.test(l),
    );
    if (other.length > 0)
      reasons.push(
        `package.json のバージョン以外の行が変わる: ${other[0].trim()}`,
      );
  } else if (!type) {
    reasons.push('タイトルが Conventional Commits ではない');
  } else if (type[3]) {
    reasons.push('破壊的変更(!)');
  } else if (!policy.autoTypes.includes(type[1])) {
    reasons.push(`type が ${type[1]}(挙動を変える種類)`);
  }

  const judgePaths = policy.judgePaths.map((p) => new RegExp(p));
  const exempt = isDependabot ? ['package.json', 'yarn.lock'] : [];
  const hits = pr.files
    .map((f) => f.path)
    .filter(
      (p) =>
        !exempt.includes(p) &&
        !TEST_FILE.test(p) &&
        judgePaths.some((re) => re.test(p)),
    );
  if (hits.length > 0) reasons.push(`判断が要るファイル: ${hits.join(', ')}`);

  if (!isDependabot) {
    const lines = pr.files.reduce(
      (n, f) => n + f.added.length + f.removed.length,
      0,
    );
    if (lines > policy.maxChangedLines || pr.files.length > policy.maxFiles)
      reasons.push(`大きい: ${pr.files.length} ファイル・${lines} 行`);
  }

  const tests = pr.files.filter((f) => TEST_FILE.test(f.path));
  const removedCases = tests
    .flatMap((f) => f.removed)
    .filter((l) => TEST_CASE.test(l));
  const addedCases = tests
    .flatMap((f) => f.added)
    .filter((l) => TEST_CASE.test(l));
  if (removedCases.length > addedCases.length)
    reasons.push(
      `テストケースが減る: -${removedCases.length} +${addedCases.length}`,
    );
  if (tests.some((f) => f.added.some((l) => WEAKENED_TEST.test(l))))
    reasons.push(
      'テストを止める修飾(.skip / .only / .skipIf など)を足している',
    );

  const source = pr.files.filter(
    (f) => f.path.startsWith('src/') && !TEST_FILE.test(f.path),
  );
  const before = japaneseRuns(source.flatMap((f) => f.removed));
  const after = japaneseRuns(source.flatMap((f) => f.added));
  const changed = [
    ...[...before].filter((x) => !after.has(x)),
    ...[...after].filter((x) => !before.has(x)),
  ];
  if (changed.length > 0)
    reasons.push(
      `日本語の文言が変わる: ${changed
        .slice(0, 5)
        .map((s) => `「${s}」`)
        .join(' ')}`,
    );

  return {
    verdict: reasons.length > 0 ? 'needs-maintainer' : 'auto-ok',
    reasons,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const {
    BASE_SHA,
    HEAD_SHA,
    PR_TITLE,
    PR_AUTHOR,
    GITHUB_OUTPUT,
    GITHUB_STEP_SUMMARY,
  } = process.env;
  // --text: PR が .gitattributes で差分を binary 扱いにして中身の検査を外せないようにする
  const diff = execFileSync(
    'git',
    [
      '-c',
      'core.quotePath=false',
      'diff',
      '--text',
      '--unified=0',
      '--no-color',
      '--no-renames',
      '--no-ext-diff',
      `${BASE_SHA}...${HEAD_SHA}`,
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const policy = JSON.parse(readFileSync('.github/merge-policy.json', 'utf8'));
  const result = classify(
    { title: PR_TITLE, author: PR_AUTHOR, files: parseDiff(diff) },
    policy,
  );
  const summary = [
    `## merge-gate: ${result.verdict}`,
    '',
    ...(result.reasons.length > 0
      ? result.reasons.map((r) => `- ${r}`)
      : ['- .github/merge-policy.json の条件をすべて満たす']),
    '',
  ].join('\n');
  console.log(summary);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, summary);
  if (GITHUB_OUTPUT)
    appendFileSync(GITHUB_OUTPUT, `verdict=${result.verdict}\n`);
}

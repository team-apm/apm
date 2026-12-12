import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // renderer のコンポーネントは E2E で確かめ、Vitest では判断を純関数(.ts)に出してテストする。分母に入れると、テストしない行の分だけ率が下がる
      exclude: ['src/renderer/**/*.tsx'],
      // coverage.txt は CI がジョブサマリーへ貼る用
      reporter: ['text-summary', ['text', { file: 'coverage.txt' }], 'html'],
    },
  },
});

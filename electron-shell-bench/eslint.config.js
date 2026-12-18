import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'dist-electron/**', 'release/**', 'node_modules/**', '**/*.d.ts'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // 壳边界守护：electron/shell/ 内禁止 import 业务文件（electron/index.ts、electron/main.ts）
    // 与渲染端源码（src/**）。壳只允许依赖 shell 自身与 shared/ 契约层。
    // 用 regex 而非 minimatch：规范要求相对 import 带 .ts 扩展名，
    // '../index' 这类模式永不命中（minimatch 不省略扩展名，实测缺陷）——
    // 详见 electron/shell/eslint-boundary.test.ts 探针（改坏规则即红）。
    files: ['electron/shell/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              // shell 各层级 → electron/ 根的业务入口（index.ts / main.ts，含无扩展名写法）
              regex: String.raw`^\.\./(\.\./){0,3}(index|main)(\.tsx?)?$`,
              message: '壳层（electron/shell）禁止 import 业务/引导文件，只允许 shell 与 shared。',
            },
            {
              // 任意深度的 ../xxx/src/ 形式（目录段不误伤 mysrc/ 之类命名）
              regex: String.raw`(\.\./)+([^/]*/)*src/`,
              message: '壳层（electron/shell）禁止依赖渲染端源码（src/**）。',
            },
          ],
        },
      ],
    },
  },
);

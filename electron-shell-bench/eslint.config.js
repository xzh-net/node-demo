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
    files: ['electron/shell/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../index', '../main', '../../index', '../../main'],
              message: '壳层（electron/shell）禁止 import 业务/引导文件，只允许 shell 与 shared。',
            },
            {
              group: ['../src/**', '../../src/**', '../../../src/**'],
              message: '壳层（electron/shell）禁止依赖渲染端源码（src/**）。',
            },
          ],
        },
      ],
    },
  },
);

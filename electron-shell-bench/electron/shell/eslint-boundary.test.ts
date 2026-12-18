// 壳边界 ESLint 规则探针（boundary.test.ts 的第一道防线的可执行证明）：
// 用 ESLint 真实 lint一段探针代码，断言 no-restricted-imports 的命中/放行行为。
// 背景（实测缺陷）：规范要求相对 import 带 .ts 扩展名，而规则模式若写成 '../index'
// 将永不命中（minimatch 不省略扩展名）——本文件让该缺陷无法再次悄悄出现。

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const PROBE_FILE = 'electron/shell/__boundary-probe.ts';

async function lintProbe(code: string): Promise<boolean> {
  const eslint = new ESLint({ cwd: process.cwd() });
  const [result] = await eslint.lintText(code, { filePath: PROBE_FILE });
  return result.messages.some(message => message.ruleId === 'no-restricted-imports');
}

describe('壳边界 ESLint 规则（探针）', () => {
  it('拦截：壳 import 业务入口 ../index.ts（带 .ts 扩展名）', async () => {
    expect(await lintProbe("import '../../index.ts';\n")).toBe(true);
    expect(await lintProbe("import '../index.ts';\n")).toBe(true);
  });

  it('拦截：更深层级的业务入口 ../../index.ts', async () => {
    expect(await lintProbe("import '../../../index.ts';\n")).toBe(true);
  });

  it('拦截：壳 import 渲染端源码（任意深度的 src/）', async () => {
    expect(await lintProbe("import '../../src/App.tsx';\n")).toBe(true);
    expect(await lintProbe("import '../src/App.tsx';\n")).toBe(true);
    expect(await lintProbe("import '../../../src/features/shell/store.ts';\n")).toBe(true);
  });

  it('放行：壳内相对 import 与 shared 契约层', async () => {
    expect(await lintProbe("import './surface/tab-registry.ts';\n")).toBe(false);
    expect(await lintProbe("import './index.ts';\n")).toBe(false);
    expect(await lintProbe("import '../../shared/ipc.ts';\n")).toBe(false);
    expect(await lintProbe("import '../../shared/index.ts';\n")).toBe(false);
  });
});

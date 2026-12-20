// 页面注册表（渲染端 feature 页的挂载点）：
// - 壳框架提供机制（本文件所在模块），业务在 src/pages/index.ts 注册自己的页面
// - 与主进程侧 ShellConfig.featureTabs 配对：一边给标签，一边给组件
// - 重复路由 / 非 #/ 路由 = 接入错误，启动即抛（shellbench: 前缀）

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentType } from 'react';

const FakePage = (): null => null;

async function freshRegistry(): Promise<typeof import('./page-registry.ts')> {
  return await import('./page-registry.ts');
}

describe('page-registry', () => {
  beforeEach(() => {
    vi.resetModules(); // 注册表是模块级状态，每个用例取全新实例
  });

  it('未注册任何页面时 getPages 为空', async () => {
    const { getPages } = await freshRegistry();
    expect(getPages()).toEqual([]);
  });

  it('注册后按注册顺序取回路由与组件', async () => {
    const { registerPage, getPages } = await freshRegistry();
    registerPage('#/', FakePage);
    registerPage('#/report', FakePage);
    expect(getPages()).toEqual([
      { route: '#/', component: FakePage },
      { route: '#/report', component: FakePage },
    ]);
  });

  it('重复路由注册抛错（防止静默覆盖）', async () => {
    const { registerPage } = await freshRegistry();
    registerPage('#/', FakePage);
    expect(() => registerPage('#/', FakePage)).toThrow(/shellbench:/);
  });

  it('unregister 后同路由可重新注册（HMR：模块重执行前先注销，热更新不抛错）', async () => {
    const { registerPage, unregisterPage, getPages } = await freshRegistry();
    registerPage('#/', FakePage);
    unregisterPage('#/');
    expect(getPages()).toEqual([]);
    registerPage('#/', FakePage); // 重注册 = 热更新后的模块再次执行
    expect(getPages()).toEqual([{ route: '#/', component: FakePage }]);
  });

  it('unregisterPage 不存在的路由静默无效果', async () => {
    const { unregisterPage, getPages } = await freshRegistry();
    unregisterPage('#/nope');
    expect(getPages()).toEqual([]);
  });

  it('非 #/ 前缀的路由抛错（路由拼写错误尽早暴露）', async () => {
    const { registerPage } = await freshRegistry();
    expect(() => registerPage('/settings', FakePage)).toThrow(/shellbench:/);
    expect(() => registerPage('#settings', FakePage)).toThrow(/shellbench:/);
    expect(() => registerPage('', FakePage)).toThrow(/shellbench:/);
  });

  it('注册非组件值不抛错（组件形态由 React 自己兜底，注册表不猜）', async () => {
    const { registerPage, getPages } = await freshRegistry();
    registerPage('#/', undefined as unknown as ComponentType);
    expect(getPages()).toHaveLength(1);
  });
});

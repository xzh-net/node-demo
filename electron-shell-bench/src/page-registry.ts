// 页面注册表（渲染端 feature 页的挂载点）：
// - 壳框架提供机制（本模块），业务在 src/pages/index.ts 注册自己的页面组件
// - 与主进程侧 ShellConfig.featureTabs 配对：一边给标签（标签栏显示什么），
//   一边给组件（hash 路由渲染什么）；漏一侧的表现是"有标签无页面"
// - 重复路由 / 非 #/ 路由 = 接入错误，注册即抛（shellbench: 前缀）

import type { ComponentType } from 'react';

export interface PageEntry {
  route: string;
  component: ComponentType;
}

const pages = new Map<string, PageEntry>();

/** 注册 feature 页。路由必须以 #/ 开头；重复路由抛错（防止静默覆盖）。 */
export function registerPage(route: string, component: ComponentType): void {
  if (!route.startsWith('#/')) {
    throw new Error(`shellbench: 非法页面路由 ${JSON.stringify(route)}（必须以 #/ 开头）`);
  }
  if (pages.has(route)) {
    throw new Error(`shellbench: 页面路由已注册 ${route}（重复注册会被静默覆盖）`);
  }
  pages.set(route, { route, component });
}

/**
 * 注销页面——供 HMR：热更新前调用，使更新后的模块能重新注册同路由。
 * 不存在的路由静默无效果（幂等）。
 */
export function unregisterPage(route: string): void {
  pages.delete(route);
}

/** 已注册页面（按注册顺序）——App 据此做 keep-alive 全量挂载 + display 切换。 */
export function getPages(): PageEntry[] {
  return [...pages.values()];
}

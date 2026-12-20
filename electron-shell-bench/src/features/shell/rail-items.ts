// 竖栏配置——占位数据与骨架分离（方案 A 核心约定）：
// 后续业务扩展只改这份数据（或换成 page-registry 派生），Rail 组件不动。
// route = feature 页导航；action = 直接动作（D12：网页每次点击开新标签）；
// 两者都缺 = 占位项（title 提示，点击 no-op，等业务接入）。
// 有 route 的项必须与 electron/index.ts 的 featureTabs 成对（开发规范 §10 第 4 步）。

import type { LucideIcon } from 'lucide-react';
import { Globe, House, SlidersHorizontal, Terminal } from 'lucide-react';

export interface RailItem {
  id: string;
  label: string;
  icon: LucideIcon;
  /** feature 页 hash 路由（须与 featureTabs/page-registry 成对登记） */
  route?: string;
  /** 直接动作（D12）：网页/终端每次点击开新标签 */
  action?: 'new-web-tab' | 'new-terminal';
}

/** 竖栏主体项（自上而下） */
export const RAIL_ITEMS: readonly RailItem[] = [
  { id: 'home', label: '工作台', icon: House, route: '#/' },
  { id: 'web', label: '网页', icon: Globe, action: 'new-web-tab' },
  { id: 'terminal', label: '终端', icon: Terminal, action: 'new-terminal' },
];

/** 钉底项（竖栏最下方，mt-auto 固定） */
export const RAIL_SETTINGS_ITEM: RailItem = {
  id: 'settings',
  label: '设置',
  icon: SlidersHorizontal,
  route: '#/settings',
};

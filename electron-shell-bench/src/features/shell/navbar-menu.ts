// 地址栏右侧菜单（D20 用户截图裁定六项）的纯逻辑：
// - 条目构造（buildMoreItems/buildHistoryItems）与动作分发（dispatchMore）与 UI/IPC 解耦——
//   原生弹出菜单项无法被 e2e 自动点击（平台限制，仓库既有记录同族），内容与分发由本模块单测锁定
// - Navbar只负责：取状态 → 构造条目 → menu:popup-items 原生弹出 → 按返回 id 分发
// - 分隔线：separator=true 表示在该条目前画一条线（与截图分组一致）

import type { HistoryEntry } from '../../../shared/history.ts';

export interface MenuItemSpec {
  /** 条目 id（分隔线无） */
  id?: string;
  /** 条目文案（分隔线无） */
  label?: string;
  /** 禁用态（构建方恒给显式布尔） */
  enabled: boolean;
  /** true = 在本条目前画分隔线 */
  separator?: boolean;
}

/** ... 菜单六项（用户截图顺序与分组）：缩放组 / 打开组 / 清除组。enabled 恒为显式布尔。 */
export function buildMoreItems(state: { hasUrl: boolean; level: number }): MenuItemSpec[] {
  const { hasUrl, level } = state;
  return [
    { id: 'zoom-in', label: '放大', enabled: true },
    { id: 'zoom-out', label: '缩小', enabled: true },
    { id: 'zoom-reset', label: '重置缩放', enabled: level !== 0 },
    { id: 'copy', label: '复制链接', enabled: hasUrl, separator: true },
    { id: 'external', label: '在浏览器中打开', enabled: hasUrl },
    { id: 'clear', label: '清除历史记录', enabled: true, separator: true },
  ];
}

/** 历史下拉条目：id=序号（回查用）、label=title||去 scheme url；空历史给禁用占位（maru 同款）。 */
export function buildHistoryItems(entries: readonly HistoryEntry[]): MenuItemSpec[] {
  if (entries.length === 0) {
    return [{ id: 'none', label: '暂无浏览记录', enabled: false }];
  }
  return entries.map((entry, index) => ({
    id: `h${index}`,
    label: entry.title || entry.url.replace(/^https?:\/\//, ''),
    enabled: true,
  }));
}

/** 动作侧上下文（Navbar 注入真实实现；单测注入 vi.fn）。 */
export interface MoreOps {
  zoom(action: 'in' | 'out' | 'reset'): void;
  copyLink(): void;
  openExternal(): void;
  clearHistory(): void;
}

/** 按选中 id 分发 ... 菜单动作；未知 id 静默忽略（防脏选择穿透）。 */
export function dispatchMore(id: string, ops: MoreOps): void {
  switch (id) {
    case 'zoom-in':
      ops.zoom('in');
      return;
    case 'zoom-out':
      ops.zoom('out');
      return;
    case 'zoom-reset':
      ops.zoom('reset');
      return;
    case 'copy':
      ops.copyLink();
      return;
    case 'external':
      ops.openExternal();
      return;
    case 'clear':
      ops.clearHistory();
      return;
    default:
      return;
  }
}

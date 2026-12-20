// 标签/窗口状态镜像（§5.6 单向数据流）：
// 主进程 tab-registry 是权威，渲染端只存最新快照 + 薄 action（invoke 后
// 等权威推送回填，不自己猜状态）。revision 用于丢弃乱序的旧快照。

import { create } from 'zustand';
import { isTabsSnapshot } from '../../../shared/tab.ts';
import type { TabRecord, TabsSnapshot } from '../../../shared/tab.ts';

interface ShellState {
  tabs: TabRecord[];
  activeId: string | null;
  revision: number;
  maximized: boolean;

  applySnapshot(snapshot: TabsSnapshot): void;
  setMaximized(maximized: boolean): void;

  openTab(url?: string): Promise<void>;
  closeTab(tabId: string): Promise<void>;
  activateTab(tabId: string): Promise<void>;
  /** 打开/激活 feature 路由页（D10）：置 hash；标签存在则激活，不存在则经
   *  tabs:open 的 featureRoute 由主进程按种子重建（设置标签关闭后的重开路径）。 */
  openFeature(route: string): Promise<void>;
  /** 开新终端标签（D12：竖栏每次点击开一个；pty 由 TerminalView 订阅后启动） */
  openTerminal(): Promise<void>;
  navigate(url: string): Promise<void>;
  back(): Promise<void>;
  forward(): Promise<void>;
  reload(): Promise<void>;
}

export const useShellStore = create<ShellState>((set, get) => ({
  tabs: [],
  activeId: null,
  revision: -1,
  maximized: false,

  applySnapshot(snapshot) {
    if (!isTabsSnapshot(snapshot)) return; // 信任边界：非法载荷直接丢弃（guard 约定落地）
    if (snapshot.revision < get().revision) return; // 丢弃过期快照
    set({ tabs: snapshot.tabs, activeId: snapshot.activeId, revision: snapshot.revision });
  },
  setMaximized(maximized) {
    if (typeof maximized !== 'boolean') return; // 信任边界：坏载荷丢弃（guard 约定）
    set({ maximized });
  },

  async openTab(url) {
    await window.shellbench.invoke('tabs:open', url !== undefined ? { url } : {});
  },
  async closeTab(tabId) {
    await window.shellbench.invoke('tabs:close', { tabId });
  },
  async activateTab(tabId) {
    if (get().activeId === tabId) return;
    await window.shellbench.invoke('tabs:activate', { tabId });
  },
  async openFeature(route) {
    if (window.location.hash !== route) window.location.hash = route;
    const target = get().tabs.find(tab => tab.kind === 'feature' && tab.route === route);
    if (target) {
      await get().activateTab(target.id);
      return;
    }
    await window.shellbench.invoke('tabs:open', { featureRoute: route });
  },
  async openTerminal() {
    await window.shellbench.invoke('tabs:open', { terminal: true });
  },
  async navigate(url) {
    await window.shellbench.invoke('browser:navigate', { url });
  },
  async back() {
    await window.shellbench.invoke('browser:back');
  },
  async forward() {
    await window.shellbench.invoke('browser:forward');
  },
  async reload() {
    await window.shellbench.invoke('browser:reload');
  },
}));

export function selectActiveTab(state: ShellState): TabRecord | null {
  return state.tabs.find(tab => tab.id === state.activeId) ?? null;
}

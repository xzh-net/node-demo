// 标签注册表（主进程权威状态，决议 D1 + 状态镜像模式 §5.6）：
// - 纯数据 + 发布回调，不依赖 Electron——可在 node 环境直测
// - 每次变更 revision++ 并推整包 TabsSnapshot，渲染端只镜像
// - 工作台等业务 feature 标签不可关闭；设置标签可关（D10，种子 closeable），
//   关后经 ensureFeature 按种子重建；web 标签受 maxTabs 上限约束

import type { TabRecord, TabsSnapshot } from '../../../shared/tab.ts';

export interface FeatureSeed {
  id: string;
  route: string;
  title: string;
  /** 关闭按钮可见性（缺省 false；设置标签 true） */
  closeable?: boolean;
}

export interface TabRegistryDeps {
  /** 状态变更发布（createShell 接到 tabs:state 事件） */
  publish(snapshot: TabsSnapshot): void;
  /** 标签上限（来自 settings.browser.maxTabs，每次创建时现取） */
  maxTabs(): number;
  /** 每次变更后的通知（D18：会话防抖落盘接此回调；缺省不接） */
  onChanged?(): void;
}

/** 壳自带的设置页种子（设置页是壳能力，恒在播种序列最后；可关闭 +可重建，D10）。 */
export const SETTINGS_SEED: FeatureSeed = {
  id: 'settings',
  route: '#/settings',
  title: '设置',
  closeable: true,
};

/** createShell 的播种序列（纯函数）：业务 featureTabs 在前，壳设置页恒在最后。
 *  业务页在 ShellConfig.featureTabs 登记；对应组件在渲染端 src/pages/index.ts 注册。 */
export function resolveSeedTabs(featureTabs?: readonly FeatureSeed[]): FeatureSeed[] {
  return [...(featureTabs ?? []), SETTINGS_SEED];
}

export class TabRegistry {
  private tabs: TabRecord[] = [];
  private activeId: string | null = null;
  private revision = 0;
  private webCounter = 0;
  private terminalCounter = 0;
  private readonly seeds: FeatureSeed[] = [];
  private readonly deps: TabRegistryDeps;

  constructor(deps: TabRegistryDeps) {
    this.deps = deps;
  }

  /** 启动时播种 feature 标签（幂等：已有同 id 则跳过；种子按 route 记忆供 ensureFeature 重建）。 */
  seedFeatures(seeds: readonly FeatureSeed[]): void {
    for (const seed of seeds) {
      const remembered = this.seeds.findIndex(item => item.route === seed.route);
      if (remembered >= 0) this.seeds[remembered] = seed;
      else this.seeds.push(seed);

      if (this.tabs.some(tab => tab.id === seed.id)) continue;
      this.tabs.push({
        id: seed.id,
        kind: 'feature',
        route: seed.route,
        title: seed.title,
        closeable: seed.closeable ?? false,
      });
    }
    if (this.activeId === null && this.tabs.length > 0) {
      this.activeId = this.tabs[0].id;
    }
    this.publish();
  }

  /** 按路由确保 feature 标签存在（D10：设置标签关闭后的重开路径）；
   *  已存在返回既有标签，未知路由（无种子）返回 null。 */
  ensureFeature(route: string): TabRecord | null {
    const existing = this.tabs.find(tab => tab.kind === 'feature' && tab.route === route);
    if (existing) return { ...existing };

    const seed = this.seeds.find(item => item.route === route);
    if (!seed) return null;
    const tab: TabRecord = {
      id: seed.id,
      kind: 'feature',
      route: seed.route,
      title: seed.title,
      closeable: seed.closeable ?? false,
    };
    this.tabs.push(tab);
    this.publish();
    return { ...tab };
  }

  snapshot(): TabsSnapshot {
    return {
      tabs: this.tabs.map(tab => ({ ...tab })),
      activeId: this.activeId,
      revision: this.revision,
    };
  }

  get(id: string): TabRecord | undefined {
    const found = this.tabs.find(tab => tab.id === id);
    return found ? { ...found } : undefined;
  }

  active(): TabRecord | null {
    return this.activeId ? this.get(this.activeId) ?? null : null;
  }

  count(): number {
    return this.tabs.length;
  }

  /** 创建 web 标签；url 缺省 = 空白新标签页（D13：默认不预载示例站）。超限抛错。 */
  create(url?: string): TabRecord {
    const limit = this.deps.maxTabs();
    if (this.tabs.filter(tab => tab.kind === 'web').length >= limit) {
      throw new Error(`标签数量已达上限（${limit} 个），请先关闭部分标签`);
    }
    this.webCounter += 1;
    const tab: TabRecord = {
      id: `web-${this.webCounter}`,
      kind: 'web',
      title: url ?? '新标签页',
      closeable: true,
      canGoBack: false,
      canGoForward: false,
      ...(url !== undefined ? { url, loading: true } : {}),
    };
    this.tabs.push(tab);
    this.publish();
    return { ...tab };
  }

  /** 创建终端标签（D12：竖栏每次点击开一个）；数量受 maxTabs 约束（进程安全）。 */
  createTerminal(): TabRecord {
    const limit = this.deps.maxTabs();
    if (this.tabs.filter(tab => tab.kind === 'terminal').length >= limit) {
      throw new Error(`终端数量已达上限（${limit} 个），请先关闭部分终端`);
    }
    this.terminalCounter += 1;
    const tab: TabRecord = {
      id: `term-${this.terminalCounter}`,
      kind: 'terminal',
      title: `终端 ${this.terminalCounter}`,
      closeable: true,
    };
    this.tabs.push(tab);
    this.publish();
    return { ...tab };
  }

  /** 关闭标签；feature 标签被忽略（返回 false）。关闭激活标签时自动切到剩余第一个。 */
  close(id: string): boolean {
    const index = this.tabs.findIndex(tab => tab.id === id);
    if (index === -1) return false;
    if (!this.tabs[index].closeable) return false;

    this.tabs.splice(index, 1);
    if (this.activeId === id) {
      this.activeId = this.tabs[0]?.id ?? null;
    }
    this.publish();
    return true;
  }

  activate(id: string): boolean {
    if (!this.tabs.some(tab => tab.id === id)) return false;
    this.activeId = id;
    this.publish();
    return true;
  }

  /** 局部更新（导航状态、标题、加载态），字段缺失不动。 */
  update(id: string, patch: Partial<TabRecord>): void {
    const tab = this.tabs.find(item => item.id === id);
    if (!tab) return;
    Object.assign(tab, patch);
    this.publish();
  }

  private publish(): void {
    this.revision += 1;
    this.deps.publish(this.snapshot());
    this.deps.onChanged?.();
  }
}

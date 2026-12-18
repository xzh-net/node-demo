// 调试工具动态绑定控制器（两通道架构 · 层1：应用内给人用的调试通道）。
// 背景：Electron 的调试工具是 per-WebContents 的（框架无全局唯一实例）——
// 本控制器在程序层模拟"全局唯一"效果：任何时刻至多一个调试窗口，
// 且它始终绑定在"当前激活页"上（F12 所见即当前页的调试页、网络请求即当前页的）。
// 切换窗体时接力转移（关旧开新——框架不允许把调试实例从 A 页转移到 B 页）。
//
// 布局记忆（缺陷1）：打开一律不传 mode → 交给 Electron 的 last-used 机制
// （d.ts："Defaults to last used dock state"，electron#39734 / VS Code 同款依赖），
// 用户在 Dock side 菜单手动选择的"分开/合并"在重开与新目标上被恢复。
// 为什么不用程序采样（probe→会话偏好）：实测矩阵证明程序化 openDevTools 的
// undocked/detach 在本环境不产生独立窗口、devtools 前端无可用 JS API——
// 分离态只能由用户真实操作产生，采样方案无法被自动化验证（证据链见任务清单）。
//
// 目标接口注入 → 纯逻辑可单测（devtools.test.ts）。

import type { DevtoolsState } from '../../shared/ipc-map.ts';

/** 控制器只依赖这些能力（WebContents 的最小子集），测试用假对象驱动。 */
export interface DevtoolsTarget {
  isDestroyed(): boolean;
  isDevToolsOpened(): boolean;
  /** 不传 mode = Electron last-used（按目标记忆用户上次的分开/合并） */
  openDevTools(): void;
  closeDevTools(): void;
}

export interface ActiveTarget {
  target: DevtoolsTarget;
  kind: 'host' | 'web';
}

/**
 * 调试面板是否处于"分离"（undocked/detached：独立窗口托管 devtools webContents）。
 * 用于 TabHost 的让位判定：停靠（docked，无窗口托管）→ Electron 接管分栏 bounds，
 * 我们让位；分离 → 不占内容区，照常铺排（否则 resize 后 bounds 过时）。
 * 结构化入参（无 electron 运行时依赖）→ 纯逻辑可单测。
 */
export function isDevtoolsUndocked(
  devtoolsWc: { isDestroyed(): boolean } | null | undefined,
  windows: readonly { readonly webContents: unknown; isDestroyed?(): boolean }[],
): boolean {
  if (!devtoolsWc || devtoolsWc.isDestroyed()) return false;
  return windows.some(window => window.webContents === devtoolsWc && !window.isDestroyed?.());
}

export class DevtoolsController {
  /** 当前绑定目标（null=无人持有；真实开闭状态以 isDevToolsOpened 为准，防手动关闭失真） */
  private bound: DevtoolsTarget | null = null;
  private boundKind: 'host' | 'web' | null = null;
  private readonly deps: {
    getActive(): ActiveTarget | null;
    /** 可观测性：分支决策与身份比较结果（生产接日志，测试可空） */
    debug?(message: string): void;
  };

  constructor(deps: DevtoolsController['deps']) {
    this.deps = deps;
  }

  getState(): DevtoolsState {
    if (this.bound && !this.bound.isDestroyed() && this.bound.isDevToolsOpened()) {
      return { open: true, target: this.boundKind };
    }
    return { open: false, target: null };
  }

  /** F12 / 菜单入口：开当前页的调试页；已开则关（同目标幂等切换）。 */
  toggle(): DevtoolsState {
    const active = this.deps.getActive();
    if (!active) return this.getState();
    const state = this.getState();
    this.deps.debug?.(
      `toggle: state=${JSON.stringify(state)} boundIsTarget=${this.bound === active.target} kind=${active.kind}`,
    );
    if (state.open && this.bound === active.target) {
      active.target.closeDevTools();
      return { open: false, target: null };
    }
    return this.relayTo(active);
  }

  /** 激活页变化后的跟随（仅在开启中转移；这就是"切换窗体、调试页跟着走"）。 */
  follow(): DevtoolsState {
    const state = this.getState();
    this.deps.debug?.(
      `follow: state=${JSON.stringify(state)} bound=${this.bound ? (this.bound.isDestroyed() ? 'destroyed' : this.bound.isDevToolsOpened() ? 'open' : 'closed') : 'null'} active=${this.deps.getActive() ? 'yes' : 'no'}`,
    );
    if (!state.open) return state;
    const active = this.deps.getActive();
    if (!active || active.target === this.bound) return state;
    return this.relayTo(active);
  }

  /** 接力：先换绑（旧目标的关闭动作不会误清新状态）→ 关旧 → 开新（不传 mode）。 */
  private relayTo(active: ActiveTarget): DevtoolsState {
    const previous = this.bound;
    this.bound = active.target;
    this.boundKind = active.kind;
    this.deps.debug?.(`relay: → ${active.kind}`);

    const openNew = (): void => {
      if (!active.target.isDestroyed() && !active.target.isDevToolsOpened()) {
        active.target.openDevTools(); // 不传 mode → Electron last-used 记忆用户布局选择
      }
    };

    if (
      previous &&
      previous !== active.target &&
      !previous.isDestroyed() &&
      previous.isDevToolsOpened()
    ) {
      previous.closeDevTools();
      if (previous.isDestroyed() || !previous.isDevToolsOpened()) {
        openNew(); // 同步关闭语义（测试假对象）→ 立即开
      } else {
        // Electron 的关闭是异步落定的：同 tick close→open 会被吞（实测竞态，
        // e2e 曾复现"接力后面板丢失"）→ 等旧面板真正关闭/销毁后再开新；
        // 50ms 轮询、2s 上限兜底（宁可开也不丢面板）。
        const waitClosed = (attempts: number): void => {
          if (previous.isDestroyed() || !previous.isDevToolsOpened() || attempts <= 0) {
            openNew();
            return;
          }
          setTimeout(() => waitClosed(attempts - 1), 50);
        };
        waitClosed(40);
      }
    } else {
      openNew();
    }
    return { open: true, target: active.kind };
  }
}

// WebContentsView 托管（决议 D1：只有 web 标签拥有视图）。
// - 视图无 preload、无 bridge——外部站点拿不到任何 IPC 能力
// - 布局：视图铺在固定 chrome（标题栏+标签栏+地址栏）之下，窗口 resize 时重排
// - 导航/标题/加载态事件回灌注册表（经 onNavState → registry.update → 推送）
// - 打开新窗口/新标签一律走 safe-open 白名单

import { WebContentsView, type BrowserWindow, type WebContents } from 'electron';
import type { TabRecord, TabsSnapshot } from '../../../shared/tab.ts';
import { openExternalSafely } from '../safe-open.ts';
import type { TabRegistry } from './tab-registry.ts';

export interface TabHostDeps {
  window: BrowserWindow;
  /** 固定 chrome 总高度（标题栏 + 标签栏 + 地址栏） */
  chromeHeight: number;
  registry: TabRegistry;
}

function navigationState(contents: WebContents): { canGoBack: boolean; canGoForward: boolean } {
  return {
    canGoBack: contents.navigationHistory.canGoBack(),
    canGoForward: contents.navigationHistory.canGoForward(),
  };
}

export class TabHost {
  private readonly views = new Map<string, WebContentsView>();
  private readonly deps: TabHostDeps;

  constructor(deps: TabHostDeps) {
    this.deps = deps;
  }

  /** 按注册表快照同步视图：激活标签是 web → 显示并置顶；否则全部隐藏。 */
  sync(snapshot: TabsSnapshot): void {
    const active = snapshot.tabs.find(tab => tab.id === snapshot.activeId);
    if (active && active.kind === 'web') {
      this.show(active.id);
    } else {
      this.hideAll();
    }
  }

  /** 创建（或取出）标签对应的视图并加载初始地址。 */
  ensureView(tab: TabRecord): WebContentsView {
    const existing = this.views.get(tab.id);
    if (existing) return existing;

    const view = new WebContentsView({
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        devTools: true,
      },
    });
    this.views.set(tab.id, view);
    this.deps.window.contentView.addChildView(view);
    view.setVisible(false);
    this.layoutView(view);

    const contents = view.webContents;
    const registryId = tab.id;
    const patch = (extra: Record<string, unknown>): void => {
      this.deps.registry.update(registryId, {
        ...navigationState(contents),
        ...extra,
      } satisfies Partial<TabRecord>);
    };

    contents.on('did-navigate', () => {
      patch({ url: contents.getURL(), loading: false });
    });
    contents.on('did-navigate-in-page', () => {
      patch({ url: contents.getURL() });
    });
    contents.on('page-title-updated', (_event, title) => {
      patch({ title: title || contents.getURL() });
    });
    contents.on('did-start-loading', () => patch({ loading: true }));
    contents.on('did-stop-loading', () => patch({ loading: false, title: contents.getTitle() || contents.getURL() }));
    contents.on('did-fail-load', () => patch({ loading: false }));

    contents.setWindowOpenHandler(({ url }) => {
      openExternalSafely(url);
      return { action: 'deny' };
    });

    if (tab.url) void contents.loadURL(tab.url);
    return view;
  }

  /** 显示指定 web 标签（其余隐藏），并置顶该视图。 */
  show(tabId: string): void {
    const view = this.views.get(tabId);
    if (!view) return;
    this.hideAll();
    this.layoutView(view);
    // 重新 addChildView 会把已有子视图移到最上层（叠加在渲染层之上）
    this.deps.window.contentView.addChildView(view);
    view.setVisible(true);
  }

  hideAll(): void {
    for (const view of this.views.values()) {
      view.setVisible(false);
    }
  }

  /** 窗口 resize 时重排所有视图。 */
  relayout(): void {
    for (const view of this.views.values()) {
      this.layoutView(view);
    }
  }

  /** 关闭并移除标签视图。 */
  destroy(tabId: string): void {
    const view = this.views.get(tabId);
    if (!view) return;
    this.views.delete(tabId);
    view.setVisible(false);
    this.deps.window.contentView.removeChildView(view);
    if (!view.webContents.isDestroyed()) view.webContents.close();
  }

  getActiveView(activeId: string | null): WebContentsView | null {
    if (!activeId) return null;
    return this.views.get(activeId) ?? null;
  }

  destroyAll(): void {
    for (const tabId of [...this.views.keys()]) {
      this.destroy(tabId);
    }
  }

  private layoutView(view: WebContentsView): void {
    const [width, height] = this.deps.window.getContentSize();
    view.setBounds({
      x: 0,
      y: this.deps.chromeHeight,
      width,
      height: Math.max(0, height - this.deps.chromeHeight),
    });
  }
}

// WebContentsView 托管（决议 D1：只有 web 标签拥有视图）。
// - 视图无 preload、无 bridge——外部站点拿不到任何 IPC 能力
// - 布局：视图铺在固定 chrome（标题栏+标签栏；web 标签激活时 +地址栏行，D12）之下、
//   左竖栏（RAIL_WIDTH）之右，窗口 resize 时重排（几何规则抽 computeViewBounds 纯函数）
// - 导航/标题/加载态事件回灌注册表（经 onNavState → registry.update → 推送）
// - 打开新窗口/新标签一律走 safe-open 白名单

import { BrowserWindow, WebContentsView, type WebContents } from 'electron';
import type { TabRecord, TabsSnapshot } from '../../../shared/tab.ts';
import { ROW_HEIGHT } from '../../../shared/settings.ts';
import { PICK_CSS, PICK_TOGGLE_SCRIPT } from '../comment-pick.ts';
import { isDevtoolsUndocked } from '../devtools.ts';
import { logWarn } from '../logging.ts';
import { openExternalSafely } from '../safe-open.ts';
import type { TabRegistry } from './tab-registry.ts';
import { computeViewBounds } from './view-bounds.ts';

export interface TabHostDeps {
  window: BrowserWindow;
  /** 固定 chrome 总高度（标题栏 + 标签栏；地址栏行按激活标签类型另加，D12） */
  chromeHeight: number;
  /** 左侧竖栏宽度（渲染端 Rail 同源常量 RAIL_WIDTH——视图必须让出左侧，否则盖住竖栏） */
  railWidth: number;
  registry: TabRegistry;
  /** web 视图内按 F12（外部页面没有渲染层代码，由主进程 before-input 拦截）→ 调试状态机 */
  toggleDevtools(): void;
  /** 视图实底色（按当前主题解析）——消除切换首帧透出底下的闪烁（electron#43961 社区修法） */
  backgroundColor(): string;
  /** 界面缩放因子（D18，settings.appearance.zoom/100 同源）——bounds 让位量随其缩放（评审 Q2） */
  zoom(): number;
  /** 浏览历史记录（D20）：主框架导航成功 → 记录（http/https 白名单在 HistoryStore） */
  onHistory?(url: string): void;
  /** 标题就绪补写（首访 did-navigate 时常未定；未知 url 由 store 忽略） */
  onHistoryTitle?(url: string, title: string): void;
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

  /** 按注册表快照同步视图：激活标签是 web **且有地址** → 显示、置顶并聚焦（浏览器惯例）；
   *  空白标签（无 url）隐藏视图——内容区交给渲染端「最近」历史面板（D20）；
   *  否则全部隐藏并把焦点还给宿主页（保证宿主 F12/输入可用）。 */
  sync(snapshot: TabsSnapshot): void {
    const active = snapshot.tabs.find(tab => tab.id === snapshot.activeId);
    if (active && active.kind === 'web' && active.url !== undefined) {
      this.show(active.id);
    } else {
      this.hideAll();
      if (!this.deps.window.isDestroyed()) this.deps.window.webContents.focus();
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

    // 空白页语义（D13）：about:blank = 无地址——地址栏保持空、标题保持「新标签页」
    const isBlank = (url: string): boolean => url === 'about:blank' || url === '';
    const displayUrl = (url: string): string | undefined => (isBlank(url) ? undefined : url);
    const displayTitle = (title: string, url: string): string =>
      title || (isBlank(url) ? '新标签页' : url);

    // 首次 did-navigate = ensureView 的初始载入（空白标签 about:blank / 创建分支的目标地址）。
    // 空白的初始提交整段跳过（不写 url、不记历史、不 sync——did-stop-loading 会收尾
    // loading 与标题）。两个目的：① 空白语义保持（url 恒 undefined）② 防"迟到的初始提交"
    // 竞态（2026-12-22 验收实证：t+88ms 用户导航写入 url → t+108ms 迟到的初始 about:blank
    // 提交把它清掉 → 地址栏闪回、会话丢 url、恢复失败）。真正的回退到 about:blank（非首次）
    // 照常处理——D20 修复④的"回退隐藏"语义不变（宽守卫方案曾因 back 时 loading=true 误伤它，
    // 同日废弃）。
    let firstNavigate = true;
    contents.on('did-navigate', () => {
      const current = contents.getURL();
      if (firstNavigate) {
        firstNavigate = false;
        if (current === 'about:blank' || current === '') return; // 初始空白：整段跳过
      }
      this.deps.onHistory?.(current); // D20：主框架导航 → 记历史（白名单在 store）
      patch({ url: displayUrl(current), loading: false });
      // 视图让位回程（同族缺口，2026-12-22）：回退到 about:blank 等路径会把 url 清空——
      // 可见性必须跟着注册表状态走（无 url → 隐藏让位给「最近」面板），否则面板被视图盖住
      this.sync(this.deps.registry.snapshot());
    });
    contents.on('did-navigate-in-page', () => {
      patch({ url: displayUrl(contents.getURL()) });
    });
    contents.on('page-title-updated', (_event, title) => {
      this.deps.onHistoryTitle?.(contents.getURL(), title); // D20：标题就绪补写
      patch({ title: displayTitle(title, contents.getURL()) });
    });
    contents.on('did-start-loading', () => patch({ loading: true }));
    contents.on('did-stop-loading', () =>
      patch({ loading: false, title: displayTitle(contents.getTitle(), contents.getURL()) }),
    );
    contents.on('did-fail-load', () => patch({ loading: false }));

    contents.setWindowOpenHandler(({ url }) => {
      openExternalSafely(url);
      return { action: 'deny' };
    });

    // web 视图内的快捷键：外部页面无渲染层代码，由主进程 before-input 拦截。
    // F12 → 调试状态机（与宿主 F12/菜单 Ctrl+Shift+I 汇入同一动态绑定，D17 全模式可用）；
    // Ctrl+Shift+C → 元素选择 toggle（D21，与地址栏按钮同一入口）。其余键放行给页面。
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      if (input.key === 'F12') {
        event.preventDefault();
        this.deps.toggleDevtools();
        return;
      }
      if (input.key === 'C' && input.control && input.shift && !input.alt && !input.meta) {
        event.preventDefault();
        this.togglePick();
      }
    });

    // 关闭调试面板后重新铺排（让位期间 bounds 由 Electron 停靠分栏管理）
    contents.on('devtools-closed', () => {
      if (this.views.get(registryId) === view) this.relayout();
    });

    // 空白标签也显式载入 about:blank——否则 webContents 无文档，
    // 输入事件（F12/按键）无人接收（实测 devtools 注入哑火）
    void contents.loadURL(tab.url ?? 'about:blank');
    return view;
  }

  /** 显示指定 web 标签：先亮新的、再藏其余（合成器全程至少一个视图在位——
   *  消除 hideAll 先行导致的"一帧无标签可见"空窗闪烁，electron#43961 / 社区修法）；
   *  每次显示刷新实底色（首帧不透出底下内容）。 */
  show(tabId: string): void {
    const view = this.views.get(tabId);
    if (!view) return;
    this.layoutView(view);
    // 重新 addChildView 会把已有子视图移到最上层（叠加在渲染层之上）
    this.deps.window.contentView.addChildView(view);
    view.setBackgroundColor(this.deps.backgroundColor());
    view.setVisible(true); // ① 先亮新标签
    for (const [id, other] of this.views) {
      if (id !== tabId) other.setVisible(false); // ② 再藏其余
    }
    if (!view.webContents.isDestroyed()) view.webContents.focus();
  }

  hideAll(): void {
    for (const view of this.views.values()) {
      view.setVisible(false);
    }
  }

  /** 窗口 resize 时重排所有视图。 */
  /** 刷新已建视图底色（D18 主题/调色板切换后调用；创建期底色见 ensureView，终审 Important#5） */
  refreshBackground(): void {
    for (const view of this.views.values()) {
      if (!view.webContents.isDestroyed()) view.setBackgroundColor(this.deps.backgroundColor());
    }
  }

  relayout(): void {
    for (const view of this.views.values()) {
      this.layoutView(view);
    }
  }

  /** 关闭并移除标签视图。
   *  两个上下文：tabs:close（窗口存活，完整拆除）与窗口 closed（视图已随窗口
   *  销毁，只清池）——'closed' 时 Electron 已销毁子视图，再碰对象会抛
   *  "Object has been destroyed"（实测 bug，回归见 e2e）。 */
  destroy(tabId: string): void {
    const view = this.views.get(tabId);
    if (!view) return;
    this.views.delete(tabId);

    if (this.deps.window.isDestroyed()) return; // 根因守卫：窗口已死，视图已随之销毁

    try {
      view.setVisible(false);
      this.deps.window.contentView.removeChildView(view);
      if (!view.webContents.isDestroyed()) view.webContents.close();
    } catch (error) {
      // 兜底：视图可能在窗口存活期间被独立销毁（渲染崩溃等），降级为仅清池
      logWarn('tab-host', `销毁标签视图失败（已清理）：${String(error)}`);
    }
  }

  getActiveView(activeId: string | null): WebContentsView | null {
    if (!activeId) return null;
    return this.views.get(activeId) ?? null;
  }

  /** D21：切换激活 web 视图的元素选择。
   *  样式走主进程 insertCSS（浏览器侧注入不受页面 CSP 管——2026-12-23 实测定案，
   *  详见 comment-pick.ts 头注：页面侧两条 CSSOM 旁路在 Chrome148/严格 CSP 下均死），
   *  每文档只注入一次（data-sb-pick-css 标记随文档消亡，导航后自动重注）；
   *  脚本本身负责 data-sb-pick 属性开关（关 = 样式即时失效）与全部交互。
   *  返回是否已发起切换（无激活视图/视图已毁 → false，通道回 ok:false）。 */
  togglePick(): boolean {
    const view = this.getActiveView(this.deps.registry.active()?.id ?? null);
    if (!view || view.webContents.isDestroyed()) return false;
    void (async () => {
      const marked = await view.webContents
        .executeJavaScript(`!!document.documentElement.dataset.sbPickCss`)
        .catch(() => true); // 读取失败 → 跳过注入防重复
      if (!marked) {
        await view.webContents.insertCSS(PICK_CSS);
        await view.webContents.executeJavaScript(
          `document.documentElement.dataset.sbPickCss = '1'`,
        );
      }
      await view.webContents.executeJavaScript(PICK_TOGGLE_SCRIPT);
    })().catch(error => {
      logWarn('tab-host', `元素选择脚本执行失败：${String(error)}`);
    });
    return true;
  }

  destroyAll(): void {
    for (const tabId of [...this.views.keys()]) {
      this.destroy(tabId);
    }
  }

  private layoutView(view: WebContentsView): void {
    const contents = view.webContents;
    // 停靠让位：面板**停靠**（docked）时 Electron 接管该视图与面板的分栏 bounds——
    // 我们再写全屏 bounds 会把面板盖住（实测策略）。**分离**（undocked/detached，
    // 独立窗口）不占内容区 → 照常铺排，否则主窗口 resize 后视图 bounds 过时
    // （评审发现：原实现"面板开着就让位"不分停靠/分离）。面板关闭后
    // 经 devtools-closed → relayout 恢复正常铺排。
    if (
      !contents.isDestroyed() &&
      contents.isDevToolsOpened() &&
      !isDevtoolsUndocked(contents.devToolsWebContents, BrowserWindow.getAllWindows())
    ) {
      return;
    }
    const [width, height] = this.deps.window.getContentSize();
    // 地址栏行仅 web 标签激活时计入（D12）：top = 两行 chrome + ROW_HEIGHT；左让位恒为竖栏
    const top =
      this.deps.registry.active()?.kind === 'web'
        ? this.deps.chromeHeight + ROW_HEIGHT
        : this.deps.chromeHeight;
    view.setBounds(computeViewBounds([width, height], top, this.deps.railWidth, this.deps.zoom()));
  }
}

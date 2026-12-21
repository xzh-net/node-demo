// 壳框架：固定 chrome = 标题栏 / 标签栏（各 ROW_HEIGHT，两行总高 CHROME_HEIGHT）+ 左侧竖栏（RAIL_WIDTH）；
// 地址栏行仅 web 标签激活时渲染（D12，top = CHROME_HEIGHT + ROW_HEIGHT）
// + hash 路由 + 错误边界 + 主进程状态订阅。
// 视觉系统（方案 A）：仪表台调性——石墨蓝机身、信号青主色、琥珀读数；
// 颜色/阴影一律取自 tailwind.config.ts 的 token，组件内不散落硬编码色值。

import { Component, useEffect, useLayoutEffect, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { RAIL_WIDTH, ROW_HEIGHT } from '../shared/settings.ts';
import { cssVars } from '../shared/palette.ts';
import { matchesShortcut } from '../shared/shortcuts.ts';
import { isNavigateRequest } from '../shared/events.ts';
import type { AppInfo } from '../shared/ipc-map.ts';
import { useSettingsStore } from './features/settings/store.ts';
import { SettingsView } from './features/settings/SettingsView.tsx';
import { Navbar } from './features/shell/Navbar.tsx';
import { Rail } from './features/shell/Rail.tsx';
import { TabBar } from './features/shell/TabBar.tsx';
import { TerminalView } from './features/shell/TerminalView.tsx';
import { WindowControls } from './features/shell/WindowControls.tsx';
import { useShellStore } from './features/shell/store.ts';
import { TitlebarMenus } from './features/shell/TitlebarMenus.tsx';
import { TitlebarPills } from './features/shell/TitlebarPills.tsx';
import { Logo } from './components/Logo.tsx';
import { reportIpcError } from './features/shell/errors.ts';
import { getPages, registerPage, unregisterPage } from './page-registry.ts';

// 壳自带的设置页在框架侧注册；业务页面在 src/pages/index.ts 注册（成对约定见 page-registry.ts）
registerPage('#/settings', SettingsView);
// HMR：模块重执行前先注销，否则重复注册抛错 → 热更新失败 → 渲染层滞留旧代码
import.meta.hot?.dispose(() => unregisterPage('#/settings'));

// ROW_HEIGHT 从 shared 导入（与主进程 tab-host 的 chrome 行高同源）

function useHashRoute(): string {
  const [route, setRoute] = useState(() => window.location.hash || '#/');
  useEffect(() => {
    const onChange = (): void => setRoute(window.location.hash || '#/');
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[shellbench] 渲染错误：', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="m-6 rounded-xl border border-red-300 bg-red-50 p-6 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <h2 className="mb-2 text-base font-semibold">页面渲染出错</h2>
          <pre className="mb-4 overflow-auto rounded-md bg-white/70 p-3 font-mono text-xs dark:bg-black/30">
            {this.state.error.message}
          </pre>
          <button
            type="button"
            className="rounded-md bg-red-600 px-3 py-1.5 text-sm text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40"
            onClick={() => window.location.reload()}
          >
            重新加载
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function renderPage(route: string, pagesVisible: boolean): ReactNode {
  // keep-alive：所有已注册 feature 页常驻挂载、只切显示（display:none）——
  // 切换不再卸载重挂 → 无重新 fetch、无"读取中"闪现（缺陷2b，VS Code 式顺滑）。
  // 页面清单来自注册表（page-registry.ts），壳框架不写死任何页面分支。
  // pagesVisible=false（激活终端标签时）：同步 A 只在 feature 激活时改 hash，
  // 终端激活后 route 仍指向上一个 feature 页——不让位则两页上下堆叠、终端被挤到内容区底部。
  return (
    <>
      {getPages().map(({ route: pageRoute, component: Page }) => (
        <div
          key={pageRoute}
          className="h-full"
          style={{ display: pagesVisible && route === pageRoute ? 'block' : 'none' }}
        >
          <Page />
        </div>
      ))}
    </>
  );
}

export default function App() {
  const route = useHashRoute();

  const tabs = useShellStore(state => state.tabs);
  const activeId = useShellStore(state => state.activeId);
  const applySnapshot = useShellStore(state => state.applySnapshot);
  const setMaximized = useShellStore(state => state.setMaximized);
  const activateTab = useShellStore(state => state.activateTab);
  const openTab = useShellStore(state => state.openTab);
  //地址栏行按激活标签类型条件渲染（D12：仅 web 显示）
  const activeTab = tabs.find(tab => tab.id === activeId) ?? null;
  // 终端标签（D12）：keep-alive 常驻渲染，display 随激活切换
  const terminalTabs = tabs.filter(tab => tab.kind === 'terminal');

  const applyPayload = useSettingsStore(state => state.applyPayload);
  const theme = useSettingsStore(state => state.settings?.appearance.theme);
  const newTabCombo = useSettingsStore(state => state.settings?.shortcuts.newTab);

  // 状态区展示用的版本信息
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);

  // ── 订阅主进程事件 + 首次拉取（镜像模式：只接受权威推送）──
  useEffect(() => {
    const disposers = [
      window.shellbench.on('tabs:state', applySnapshot),
      window.shellbench.on('window:maximize-state', setMaximized),
      window.shellbench.on('settings:changed', applyPayload),
    ];
    void window.shellbench.invoke('tabs:get').then(applySnapshot);
    void window.shellbench.invoke('settings:get').then(applyPayload);
    void window.shellbench
      .invoke('window:is-maximized')
      .then(result => setMaximized(result.maximized));
    void window.shellbench
      .invoke('app:info')
      .then(info => setAppInfo(info))
      .catch(() => undefined);
    return () => disposers.forEach(dispose => dispose());
  }, [applySnapshot, setMaximized, applyPayload]);

  // ── 主题：theme 设置 → <html class="dark">（system 跟随媒体查询）──
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else if (theme === 'light') root.classList.remove('dark');
    else if (theme) {
      root.classList.toggle('dark', window.matchMedia('(prefers-color-scheme: dark)').matches);
    }
  }, [theme]);

  // ── 界面字体（D18）：settings.uiFont → 内联 --ui-font；空 = 移除回退 :root 默认栈 ──
  const uiFont = useSettingsStore(state => state.settings?.appearance.uiFont);
  useEffect(() => {
    const root = document.documentElement;
    if (uiFont) root.style.setProperty('--ui-font', `"${uiFont}", system-ui, sans-serif`);
    else root.style.removeProperty('--ui-font');
  }, [uiFont]);

  // ── 调色板/强调色（D18，评审 Q4）：useLayoutEffect 首绘前写 :root 变量 + data 属性；
  //    值唯一来源 shared/palette.ts（主进程窗口/视图底色同源），settings 未到前用默认套 ──
  const palette = useSettingsStore(state => state.settings?.appearance.palette);
  const accent = useSettingsStore(state => state.settings?.appearance.accent);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const resolvedPalette = palette ?? 'graphite';
    const resolvedAccent = accent ?? 'signal';
    root.dataset.palette = resolvedPalette;
    root.dataset.accent = resolvedAccent;
    for (const [name, value] of Object.entries(cssVars(resolvedPalette, resolvedAccent))) {
      root.style.setProperty(name, value);
    }
  }, [palette, accent]);

  // ── 同步 A：主进程激活了 feature 标签 → 回写 hash（渲染对应页）──
  useEffect(() => {
    const active = tabs.find(tab => tab.id === activeId);
    if (active?.kind === 'feature' && active.route && window.location.hash !== active.route) {
      window.location.hash = active.route;
    }
  }, [activeId, tabs]);

  // ── 同步 B：hash 变化（页内链接/直接改地址）→ 激活对应 feature 标签（隐藏 web 视图）──
  useEffect(() => {
    const onHashChange = (): void => {
      const hash = window.location.hash || '#/';
      const target = tabs.find(tab => tab.kind === 'feature' && tab.route === hash);
      if (target) void activateTab(target.id);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [tabs, activateTab]);

  // ── 菜单/系统发起的跳转（帮助→工作台 / 关于→设置-关于）：置 hash + 激活或重建 feature 标签。
  // 走 openFeature（D10）：标签被关闭过也能按种子重建；显式激活不可省略——若当前
  // 停在 web 标签且 hash 恰好相同，不会有 hashchange 触发同步 B，web 视图将无法被隐藏。 ──
  useEffect(() => {
    return window.shellbench.on('app:navigate', payload => {
      if (!isNavigateRequest(payload)) return; // 信任边界：坏载荷丢弃
      void useShellStore.getState().openFeature(payload.route);
    });
  }, []);

  // ── 本地快捷键（新建标签）：菜单加速器会抢 keydown，所以不进菜单 ──
  useEffect(() => {
    if (!newTabCombo) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (matchesShortcut(event, newTabCombo)) {
        event.preventDefault();
        void openTab().catch(reportIpcError);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [newTabCombo, openTab]);

  // ── F12 切换开发者工具（D17：全模式可用，dev/生产同形）。
  // 走渲染端 keydown → IPC，而不是 before-input-event/菜单加速器：
  // 合成键盘事件（e2e）到不了浏览器侧输入管线，只有渲染端路径可自动化验证；
  // 菜单只保留默认 Ctrl+Shift+I，两键互不重叠。 ──
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'F12') return;
      event.preventDefault();
      void window.shellbench.invoke('app:toggle-devtools').catch(() => undefined);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-mist text-graphite dark:bg-graphite-900 dark:text-slate-200">
      {/* 标题栏（拖拽区）：首子元素 = logo 槽，与下方竖栏同宽同右边界——上下连成一条竖轨 */}
      <header
        className="drag-region flex shrink-0 items-stretch border-b border-slate-200/80 bg-white dark:border-white/10 dark:bg-graphite-800"
        style={{ height: ROW_HEIGHT }}
      >
        <div
          className="flex shrink-0 items-center justify-center border-r border-slate-200 dark:border-white/10"
          style={{ width: RAIL_WIDTH }}
        >
          <Logo size={18} />
        </div>
        {/* 顶栏占位条：双 pill + 命令面板入口（占位语义，接缝在 TitlebarPills.tsx） */}
        <TitlebarPills />
        {/* 自绘菜单栏（方案①）：标签来自主进程 menu:list，点击弹原生子菜单。
            页面导航不再放顶栏——feature 标签常驻标签栏，是页面切换的唯一入口（去重）。 */}
        <div className="flex items-center pl-2">
          <TitlebarMenus />
        </div>
        {/* 状态区：就绪指示 + 版本（仪表台的常驻读数）；右侧接窗口按钮 */}
        <div className="ml-auto flex shrink-0 items-center gap-3">
          <span className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.7)]" />
            就绪
          </span>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
            {appInfo ? `v${appInfo.version}` : 'v—'}
          </span>
          <div className="h-full">
            <WindowControls />
          </div>
        </div>
      </header>

      {/* 主行：左竖栏 + 右列（标签栏/[地址栏行]/内容）——地址栏行仅 web 标签激活时渲染（D12） */}
      <div className="flex min-h-0 flex-1">
        <Rail route={route} />
        <div className="flex min-w-0 flex-1 flex-col">
          {/* 标签栏（ROW_HEIGHT，与主进程 chrome 对齐） */}
          <div className="shrink-0" style={{ height: ROW_HEIGHT }}>
            <TabBar />
          </div>
          {activeTab?.kind === 'web' && (
            <div className="shrink-0" style={{ height: ROW_HEIGHT }}>
              <Navbar />
            </div>
          )}
          {/* 内容区：feature 页在此渲染；激活 web 标签时 WebContentsView 覆盖此区域（已让出竖栏宽度） */}
          <main className="min-h-0 flex-1 overflow-auto bg-mist dark:bg-graphite-900">
            <ErrorBoundary>
              {renderPage(route, activeTab?.kind !== 'terminal')}
              {terminalTabs.map(tab => (
                <div
                  key={tab.id}
                  className="h-full"
                  style={{ display: tab.id === activeId ? 'block' : 'none' }}
                >
                  <TerminalView tabId={tab.id} active={tab.id === activeId} />
                </div>
              ))}
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </div>
  );
}

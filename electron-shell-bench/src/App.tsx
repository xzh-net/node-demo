// 壳框架：三行固定 chrome（标题栏 / 标签栏 / 地址栏，总高 CHROME_HEIGHT）
// + hash 路由 + 错误边界 + 主进程状态订阅。
// 路由是手写 hash 切换（决议 D2：单文档，不做 MPA、不引第三方路由）。
// 标签 ↔ 路由的双向同步（收敛式，见下方两个 effect 的注释）。

import { Component, useEffect, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { CHROME_HEIGHT } from '../shared/settings.ts';
import { matchesShortcut } from '../shared/shortcuts.ts';
import { useSettingsStore } from './features/settings/store.ts';
import { SettingsView } from './features/settings/SettingsView.tsx';
import { Navbar } from './features/shell/Navbar.tsx';
import { TabBar } from './features/shell/TabBar.tsx';
import { WindowControls } from './features/shell/WindowControls.tsx';
import { useShellStore } from './features/shell/store.ts';
import AboutPage from './pages/About.tsx';
import HomePage from './pages/Home.tsx';

const ROW_HEIGHT = CHROME_HEIGHT / 3; // 三行等高，必须与主进程 tab-host 的 chromeHeight 一致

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
        <div className="m-6 rounded-lg border border-red-200 bg-red-50 p-6 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <h2 className="mb-2 text-base font-semibold">页面渲染出错</h2>
          <pre className="mb-4 overflow-auto rounded bg-white/60 p-3 text-xs dark:bg-black/30">
            {this.state.error.message}
          </pre>
          <button
            type="button"
            className="rounded bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-700"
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

function renderPage(route: string): ReactNode {
  if (route === '#/about') return <AboutPage />;
  if (route === '#/settings') return <SettingsView />;
  return <HomePage />;
}

export default function App() {
  const route = useHashRoute();

  const tabs = useShellStore(state => state.tabs);
  const activeId = useShellStore(state => state.activeId);
  const applySnapshot = useShellStore(state => state.applySnapshot);
  const setMaximized = useShellStore(state => state.setMaximized);
  const activateTab = useShellStore(state => state.activateTab);
  const openTab = useShellStore(state => state.openTab);

  const applyPayload = useSettingsStore(state => state.applyPayload);
  const theme = useSettingsStore(state => state.settings?.appearance.theme);
  const newTabCombo = useSettingsStore(state => state.settings?.shortcuts.newTab);

  // devtools 可用性（生产 false → 不挂任何 dev 专属键位）
  const [devtoolsAvailable, setDevtoolsAvailable] = useState<boolean | null>(null);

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
      .then(info => setDevtoolsAvailable(!info.packaged))
      .catch(() => setDevtoolsAvailable(false));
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

  // ── 本地快捷键（新建标签）：菜单加速器会抢 keydown，所以不进菜单 ──
  useEffect(() => {
    if (!newTabCombo) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (matchesShortcut(event, newTabCombo)) {
        event.preventDefault();
        void openTab().catch((error: unknown) => {
          window.alert(String(error).replace(/^Error:\s*/, ''));
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [newTabCombo, openTab]);

  // ── dev 专属：F12 切换开发者工具（方案甲）。
  // 走渲染端 keydown → IPC，而不是 before-input-event/菜单加速器：
  // 合成键盘事件（e2e）到不了浏览器侧输入管线，只有渲染端路径可自动化验证；
  // 菜单只保留默认 Ctrl+Shift+I，两键互不重叠；生产（packaged）不挂监听 = 零占用。 ──
  useEffect(() => {
    if (!devtoolsAvailable) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'F12') return;
      event.preventDefault();
      void window.shellbench.invoke('app:toggle-devtools').catch(() => undefined);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [devtoolsAvailable]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-200">
      {/* 标题栏（拖拽区） */}
      <header
        className="drag-region flex shrink-0 items-center gap-4 border-b border-slate-200 bg-white pl-3 dark:border-slate-700 dark:bg-slate-800"
        style={{ height: ROW_HEIGHT }}
      >
        <span className="text-sm font-semibold tracking-wide text-slate-700 dark:text-slate-200">
          ShellBench
        </span>
        <nav className="no-drag flex items-center gap-1">
          {(
            [
              { href: '#/', label: '首页' },
              { href: '#/about', label: '关于' },
              { href: '#/settings', label: '设置' },
            ] as const
          ).map(item => (
            <a
              key={item.href}
              href={item.href}
              className={`rounded px-3 py-1 text-sm transition-colors ${
                route === item.href
                  ? 'bg-slate-200 font-medium text-slate-900 dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700/60 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto h-full">
          <WindowControls />
        </div>
      </header>

      {/* 标签栏 + 地址栏（各 ROW_HEIGHT，与主进程 chrome 对齐） */}
      <div className="shrink-0" style={{ height: ROW_HEIGHT }}>
        <TabBar />
      </div>
      <div className="shrink-0" style={{ height: ROW_HEIGHT }}>
        <Navbar />
      </div>

      {/* 内容区：feature 页在此渲染；激活 web 标签时 WebContentsView 覆盖此区域 */}
      <main className="min-h-0 flex-1 overflow-auto dark:bg-slate-950">
        <ErrorBoundary>{renderPage(route)}</ErrorBoundary>
      </main>
    </div>
  );
}

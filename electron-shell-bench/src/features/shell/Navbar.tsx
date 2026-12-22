// 地址栏行（D12 回归，仅 web 标签显示——由 App 按激活标签类型条件渲染，
// 因此本组件内无需再判 web，禁用态直接取导航能力位）：
// 前进/后退/刷新 + 地址输入 + 右侧功能区（D21 元素选择入口 + D20 ... 菜单六项——
// ... 为原生弹出菜单 menu:popup-items；历史入口已按用户裁定改为元素选择按钮）。
// 输入归一化在主进程 browser-nav.ts（唯一规则源）；本组件只负责采集与状态展示。
// 视觉：胶囊输入（D13：rounded-full 外框 + 框内地球图标，sans 占位），图标全部 lucide 线性图标。
// 菜单走原生 popup（2026-12-21 教训：渲染端下拉会遮挡 WebContentsView → 整页"跳走"）：
// 条目构造与动作分发在 navbar-menu.ts（单测锁定），本组件只负责取状态、弹出、按 id 分发。

import {
  ArrowLeft,
  ArrowRight,
  Globe,
  Loader2,
  MoreVertical,
  RotateCw,
  SquareDashedMousePointer,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { reportIpcError } from './errors.ts';
import { buildMoreItems, dispatchMore } from './navbar-menu.ts';
import { useShellStore } from './store.ts';

export function Navbar() {
  const activeTab = useShellStore(state =>
    state.tabs.find(tab => tab.id === state.activeId) ?? null,
  );
  const navigate = useShellStore(state => state.navigate);
  const back = useShellStore(state => state.back);
  const forward = useShellStore(state => state.forward);
  const reload = useShellStore(state => state.reload);

  const [input, setInput] = useState('');

  // 跟随激活标签的地址（外部导航、后退前进都会同步回输入框）
  useEffect(() => {
    setInput(activeTab?.url ?? '');
  }, [activeTab?.url]);

  const submit = (): void => {
    const value = input.trim();
    if (!value) return;
    void navigate(value).catch(reportIpcError);
  };

  const buttonClass =
    'flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-graphite disabled:opacity-30 disabled:hover:bg-transparent dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40';

  const currentUrl = activeTab?.url ?? '';

  const copyLink = (): void => {
    if (!currentUrl) return;
    void navigator.clipboard.writeText(currentUrl).catch(reportIpcError);
  };

  // 网页内容缩放（D20 用户截图裁定：菜单驱动、每视图独立；键位仍是 D18 的界面缩放——
  // 两语义并存时菜单不标注快捷键，避免"按了缩放页面"的误导）
  const zoom = async (action: 'in' | 'out' | 'reset'): Promise<void> => {
    try {
      await window.shellbench.invoke('browser:zoom', action);
    } catch (error) {
      reportIpcError(error);
    }
  };

  const openExternal = (): void => {
    if (!currentUrl) return;
    void window.shellbench.invoke('browser:open-external', { url: currentUrl }).catch(reportIpcError);
  };

  const clearHistory = (): void => {
    // 空白面板走 history:changed 事件实时刷新；历史入口已改为元素选择按钮（D21）
    void window.shellbench.invoke('history:clear').catch(reportIpcError);
  };

  // ... 按钮 → D23 自绘弹窗六项（打开时取缩放级定灰态；选中 id → dispatchMore）
  // at = 按钮右下角（CSS px，主进程换算屏幕 DIP 定位弹窗）
  const openMoreMenu = async (at: { x: number; y: number }): Promise<void> => {
    try {
      const zoomed = (await window.shellbench.invoke('browser:zoom', 'get')) as { level: number };
      const popup = (await window.shellbench.invoke('menu:popup-items', {
        items: buildMoreItems({ hasUrl: currentUrl !== '', level: zoomed.level }),
        at,
      })) as { chosen: string | null };
      if (popup.chosen) {
        dispatchMore(popup.chosen, { zoom, copyLink, openExternal, clearHistory });
      }
    } catch (error) {
      reportIpcError(error);
    }
  };

  return (
    <div
      className="flex h-full items-center gap-1.5 border-b border-slate-200/80 bg-white px-2 dark:border-white/10 dark:bg-graphite-800"
      data-testid="navbar"
    >
      <button type="button" aria-label="后退" className={buttonClass} disabled={!activeTab?.canGoBack} onClick={() => void back()}>
        <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
      </button>
      <button type="button" aria-label="前进" className={buttonClass} disabled={!activeTab?.canGoForward} onClick={() => void forward()}>
        <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
      </button>
      <button type="button" aria-label="刷新" className={buttonClass} onClick={() => void reload()}>
        {activeTab?.loading ? (
          <Loader2 size={15} className="animate-spin" aria-hidden="true" />
        ) : (
          <RotateCw size={15} strokeWidth={2} aria-hidden="true" />
        )}
      </button>

      {/* 胶囊搜索栏（参照目标 UI）：框内地球图标 + sans 占位，圆角 full */}
      <div className="mx-2 flex h-8 min-w-0 flex-1 items-center gap-2 rounded-full border border-slate-200 bg-mist px-3 transition-all focus-within:border-slate-300 focus-within:ring-2 focus-within:ring-signal-500/15 dark:border-white/10 dark:bg-graphite-900 dark:focus-within:border-white/20">
        <Globe size={14} className="shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
        <input
          type="text"
          aria-label="地址栏"
          spellCheck={false}
          placeholder="搜索或输入网址…"
          className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-graphite outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
          value={input}
          onChange={event => setInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') submit();
          }}
        />
      </div>

      {/* 右侧功能区：D21 元素选择入口（历史按钮按用户裁定改造）+ D20 ... 六项原生弹出 */}
      <div className="relative flex shrink-0 items-center gap-1">
        {/* 元素选择：注入式选择器（主进程 comment:toggle-pick；Ctrl+Shift+C 同入口）。
            悬浮提示按用户截图：文案 + CTRL/SHIFT/C 键帽；空白标签（无视图）禁用。
            wrapper 承载 group（禁用按钮自身不触发 hover）。 */}
        <span className="group relative flex">
          <button
            type="button"
            aria-label="选择要评论的元素"
            className={buttonClass}
            disabled={!currentUrl}
            onClick={() =>
              void window.shellbench.invoke('comment:toggle-pick').catch(reportIpcError)
            }
          >
            <SquareDashedMousePointer size={15} strokeWidth={2} aria-hidden="true" />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none absolute bottom-full right-0 z-30 mb-1.5 hidden whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1 shadow-pop group-hover:flex dark:border-white/10 dark:bg-graphite-800"
          >
            <span className="text-[11px] leading-5 text-slate-600 dark:text-slate-300">
              选择要评论的元素
            </span>
            <span className="ml-2 flex items-center gap-1">
              {['CTRL', 'SHIFT', 'C'].map(key => (
                <kbd
                  key={key}
                  className="rounded border border-slate-200 px-1 font-mono text-[10px] leading-4 text-slate-500 dark:border-white/10 dark:text-slate-400"
                >
                  {key}
                </kbd>
              ))}
            </span>
          </span>
        </span>
        <button
          type="button"
          aria-label="更多操作"
          aria-haspopup="menu"
          className={buttonClass}
          onClick={e => {
            const r = e.currentTarget.getBoundingClientRect();
            void openMoreMenu({ x: r.right, y: r.bottom });
          }}
        >
          <MoreVertical size={15} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
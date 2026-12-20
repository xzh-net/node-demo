// 标签栏（决议 D1 混合模型的渲染端）：
// feature 标签 → 切 hash 路由 + 激活注册表项；web 标签 → 激活（视图由主进程切换）。
// 激活态永远以主进程快照（activeId）为准，不在本地猜。
// 视觉：激活标签 = 白面 + 信号青顶栏（标签条的经典语义），未激活 = 透明浮起。

import { ArrowLeft, Maximize2, Minimize2, Plus, X } from 'lucide-react';
import type { TabRecord } from '../../../shared/tab.ts';
import { useShellStore } from './store.ts';

function Favicon({ tab }: { tab: TabRecord }) {
  if (tab.kind === 'feature') {
    return (
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-graphite text-[9px] font-bold text-white dark:bg-white dark:text-graphite">
        {tab.title.slice(0, 1)}
      </span>
    );
  }
  // web 标签不引外部 favicon（CSP img-src 'self'），用地址首字母占位
  return (
    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-signal-100 text-[9px] font-bold text-signal-700 dark:bg-signal-400/20 dark:text-signal-400">
      {(tab.url ?? 'w').replace(/^https?:\/\//, '').slice(0, 1).toUpperCase()}
    </span>
  );
}

export function TabBar({
  focusMode,
  onToggleFocus,
}: {
  focusMode: boolean;
  onToggleFocus(): void;
}) {
  const tabs = useShellStore(state => state.tabs);
  const activeId = useShellStore(state => state.activeId);
  const activateTab = useShellStore(state => state.activateTab);
  const closeTab = useShellStore(state => state.closeTab);
  const openTab = useShellStore(state => state.openTab);
  const openFeature = useShellStore(state => state.openFeature);

  const handleActivate = (tab: TabRecord): void => {
    if (tab.kind === 'feature') {
      // 双保险：设置 hash（渲染内容）+ 激活注册表（隐藏 web 视图）。
      // hash 已相同时不会触发 hashchange，所以 activate 必须显式调用。
      if (window.location.hash !== tab.route) window.location.hash = tab.route ?? '#/';
      void activateTab(tab.id);
      return;
    }
    void activateTab(tab.id);
  };

  const handleError = (action: () => Promise<void>): void => {
    void action().catch((error: unknown) => {
      console.error('[shellbench] 标签操作失败：', error);
      window.alert(String(error).replace(/^Error:\s*/, ''));
    });
  };

  return (
    <div
      className="flex h-full items-end gap-1 overflow-x-auto border-b border-slate-200/80 bg-white px-2 pt-1.5 dark:border-white/10 dark:bg-graphite-800"
      data-testid="tab-bar"
    >
      {tabs.map(tab => {
        const active = tab.id === activeId;
        return (
          <div
            key={tab.id}
            role="tab"
            tabIndex={0}
            aria-selected={active}
            className={`group flex h-7 max-w-48 min-w-28 cursor-pointer items-center gap-1.5 rounded-t-md border border-b-0 px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 ${
              active
                ? 'border-t-2 border-t-signal-500 border-slate-200 bg-white font-medium text-graphite shadow-card dark:border-white/10 dark:border-t-signal-500 dark:bg-graphite-800 dark:text-slate-100 dark:shadow-card-dark'
                : 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-graphite dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200'
            }`}
            onClick={() => handleActivate(tab)}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') handleActivate(tab);
            }}
          >
            <Favicon tab={tab} />
            <span className="truncate">{tab.title}</span>
            {tab.loading && (
              <span className="h-2.5 w-2.5 shrink-0 animate-spin rounded-full border-[1.5px] border-signal-500/40 border-t-signal-600" />
            )}
            {tab.closeable && (
              <button
                type="button"
                aria-label={`关闭 ${tab.title}`}
                className="ml-auto flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 opacity-0 hover:bg-slate-200 hover:text-slate-700 group-hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-slate-200"
                onClick={event => {
                  event.stopPropagation();
                  handleError(() => closeTab(tab.id));
                }}
              >
                <X size={11} strokeWidth={2.5} aria-hidden="true" />
              </button>
            )}
          </div>
        );
      })}

      <button
        type="button"
        aria-label="新建标签页"
        className="mb-0.5 flex h-6 w-7 shrink-0 items-center justify-center rounded text-slate-500 transition-colors hover:bg-white hover:text-signal-600 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-signal-400"
        onClick={() => handleError(() => openTab())}
      >
        <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
      </button>

      {/* 右侧控制组（D10/D11）：⤢ 内容专注（隐藏竖栏，标签栏保留放还原钮）+ ← 返回工作台 */}
      <div className="ml-auto flex shrink-0 items-center gap-1 pb-0.5">
        <button
          type="button"
          aria-label={focusMode ? '退出内容专注' : '内容专注'}
          aria-pressed={focusMode}
          title={focusMode ? '退出内容专注' : '内容专注'}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-500 transition-colors hover:bg-white hover:text-graphite dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40"
          onClick={onToggleFocus}
        >
          {focusMode ? (
            <Minimize2 size={13} strokeWidth={2} aria-hidden="true" />
          ) : (
            <Maximize2 size={13} strokeWidth={2} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          aria-label="返回工作台"
          title="返回工作台"
          className="flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-slate-500 transition-colors hover:bg-white hover:text-graphite dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40"
          onClick={() => void openFeature('#/')}
        >
          <ArrowLeft size={13} strokeWidth={2} aria-hidden="true" />
          <span className="text-[11px]">工作台</span>
        </button>
      </div>
    </div>
  );
}

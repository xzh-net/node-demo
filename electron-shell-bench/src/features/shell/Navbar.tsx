// 地址栏行（D12 回归，仅 web 标签显示——由 App 按激活标签类型条件渲染，
// 因此本组件内无需再判 web，禁用态直接取导航能力位）：
// 前进/后退/刷新 + 地址输入 + 右侧功能区（D20 对标 maru，只抄功能不抄样式：
// 历史下拉 / ... 核心集菜单——重新加载/强刷/复制链接/复制标签/开发者工具/最近历史/设置）。
// 输入归一化在主进程 browser-nav.ts（唯一规则源）；本组件只负责采集与状态展示。
// 视觉：胶囊输入（D13：rounded-full 外框 + 框内地球图标，sans 占位），图标全部 lucide 线性图标。
// 两个下拉挂 useOccluder（伸进内容区时 web 视图让位）——与工作空间菜单同模式；
// 打开期间外点/Esc 关闭（工作空间菜单同款交互）。

import { ArrowLeft, ArrowRight, Globe, History, Loader2, MoreVertical, RotateCw } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { HistoryEntry } from '../../../shared/history.ts';
import { reportIpcError } from './errors.ts';
import { useOccluder } from './useOccluder.ts';
import { useShellStore } from './store.ts';

type MenuId = 'history' | 'more' | null;

function stripped(url: string): string {
  return url.replace(/^https?:\/\//, '');
}

export function Navbar() {
  const activeTab = useShellStore(state =>
    state.tabs.find(tab => tab.id === state.activeId) ?? null,
  );
  const navigate = useShellStore(state => state.navigate);
  const back = useShellStore(state => state.back);
  const forward = useShellStore(state => state.forward);
  const reload = useShellStore(state => state.reload);

  const [input, setInput] = useState('');
  const [menu, setMenu] = useState<MenuId>(null);
  const [recent, setRecent] = useState<HistoryEntry[]>([]);
  const [zoomLevel, setZoomLevel] = useState(0); // 网页缩放级（Chromium level，0=100%）
  const rootRef = useRef<HTMLDivElement>(null);

  useOccluder(menu !== null); // 下拉伸进内容区 → web 视图让位（既有模式）

  // 历史下拉打开时拉最近12条（... 菜单不展示历史段）
  useEffect(() => {
    if (menu !== 'history') return;
    let cancelled = false;
    void window.shellbench
      .invoke('history:list', 12)
      .then(result => {
        if (!cancelled) setRecent((result as { entries: HistoryEntry[] }).entries);
      })
      .catch(reportIpcError);
    return () => {
      cancelled = true;
    };
  }, [menu]);

  // ... 菜单打开时取当前网页缩放级（重置缩放的禁用态依据）
  useEffect(() => {
    if (menu !== 'more') return;
    let cancelled = false;
    void window.shellbench
      .invoke('browser:zoom', 'get')
      .then(result => {
        if (!cancelled) setZoomLevel((result as { level: number }).level);
      })
      .catch(reportIpcError);
    return () => {
      cancelled = true;
    };
  }, [menu]);

  // 打开期间：点外部 / Escape 关闭
  useEffect(() => {
    if (menu === null) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menu]);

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
  const menuRowClass =
    'flex h-7 w-full items-center gap-2 px-2.5 text-left text-xs text-slate-600 transition-colors hover:bg-slate-100 hover:text-graphite focus-visible:outline-none dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white';
  const disabledClass = 'cursor-not-allowed opacity-40 hover:bg-transparent dark:hover:bg-transparent';
  const activeBtnClass = 'bg-slate-100 text-graphite dark:bg-white/10 dark:text-white';

  const currentUrl = activeTab?.url ?? '';
  const closeMenu = (): void => setMenu(null);

  const copyLink = (): void => {
    if (!currentUrl) return;
    void navigator.clipboard.writeText(currentUrl).catch(reportIpcError);
    closeMenu();
  };

  const gotoEntry = (entry: HistoryEntry): void => {
    void navigate(entry.url).catch(reportIpcError);
    closeMenu();
  };

  // 网页内容缩放（D20 用户截图裁定：菜单驱动、每视图独立；键位仍是 D18 的界面缩放——
  // 两语义并存时菜单不标注快捷键，避免"按了缩放页面"的误导）
  const zoom = async (action: 'in' | 'out' | 'reset'): Promise<void> => {
    try {
      const result = (await window.shellbench.invoke('browser:zoom', action)) as { level: number };
      setZoomLevel(result.level);
    } catch (error) {
      reportIpcError(error);
    }
  };

  const openExternal = (): void => {
    if (!currentUrl) return;
    void window.shellbench.invoke('browser:open-external', { url: currentUrl }).catch(reportIpcError);
    closeMenu();
  };

  const clearHistory = (): void => {
    void window.shellbench.invoke('history:clear').catch(reportIpcError);
    setRecent([]); // 本地即时清（历史按钮下拉下次打开重拉；面板走 history:changed 事件）
    closeMenu();
  };

  // ... 核心集 = 用户截图六项（分组与截图一致：缩放组 / 打开组 / 清除组）
  type MenuItem = { id: string; label: string; disabled?: boolean; run: () => void };
  const moreGroups: ReadonlyArray<ReadonlyArray<MenuItem>> = [
    [
      { id: 'zoom-in', label: '放大', run: () => void zoom('in') },
      { id: 'zoom-out', label: '缩小', run: () => void zoom('out') },
      { id: 'zoom-reset', label: '重置缩放', disabled: zoomLevel === 0, run: () => void zoom('reset') },
    ],
    [
      { id: 'copy', label: '复制链接', disabled: !currentUrl, run: copyLink },
      { id: 'external', label: '在浏览器中打开', disabled: !currentUrl, run: openExternal },
    ],
    [{ id: 'clear', label: '清除历史记录', run: clearHistory }],
  ];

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

      {/* 右侧功能区（D20 对标 maru）：历史下拉 + ... 核心集菜单 */}
      <div className="relative flex shrink-0 items-center gap-1" ref={rootRef}>
        <button
          type="button"
          aria-label="浏览历史"
          aria-haspopup="menu"
          aria-expanded={menu === 'history'}
          className={`${buttonClass} ${menu === 'history' ? activeBtnClass : ''}`}
          onClick={() => setMenu(value => (value === 'history' ? null : 'history'))}
        >
          <History size={15} strokeWidth={2} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="更多操作"
          aria-haspopup="menu"
          aria-expanded={menu === 'more'}
          className={`${buttonClass} ${menu === 'more' ? activeBtnClass : ''}`}
          onClick={() => setMenu(value => (value === 'more' ? null : 'more'))}
        >
          <MoreVertical size={15} strokeWidth={2} aria-hidden="true" />
        </button>
        {menu !== null && (
          <div
            role="menu"
            aria-label={menu === 'history' ? '历史记录菜单' : '更多操作菜单'}
            className="absolute right-0 top-full z-20 mt-1 max-h-80 min-w-[232px] overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-pop dark:border-white/10 dark:bg-graphite-800"
          >
            {menu === 'history' ? (
              recent.length === 0 ? (
                <div className="px-3 py-2 text-xs text-slate-400 dark:text-slate-500">
                  暂无浏览记录
                </div>
              ) : (
                recent.map(entry => (
                  <button
                    key={entry.url}
                    type="button"
                    role="menuitem"
                    className={menuRowClass}
                    onClick={() => gotoEntry(entry)}
                  >
                    <span className="truncate">{entry.title || stripped(entry.url)}</span>
                  </button>
                ))
              )
            ) : (
              <>
                {moreGroups.map((group, groupIndex) => (
                  <Fragment key={groupIndex}>
                    {groupIndex > 0 && (
                      <div
                        className="my-1 border-t border-slate-200 dark:border-white/10"
                        aria-hidden="true"
                      />
                    )}
                    {group.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        disabled={item.disabled}
                        className={`${menuRowClass} ${item.disabled ? disabledClass : ''}`}
                        onClick={() => item.run()}
                      >
                        <span className="flex-1">{item.label}</span>
                      </button>
                    ))}
                  </Fragment>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
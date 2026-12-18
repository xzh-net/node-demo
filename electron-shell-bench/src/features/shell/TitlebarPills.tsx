// 顶栏占位条（方案 A 顶栏左区）：单 pill「工作空间」+ 快速访问（⌘ 命令面板式弹框）。
// 工作空间菜单为纯占位（裁定：只有菜单即可，不接真实功能）：
//   切换 = 仅移动勾选（纯前端状态、无持久化）；新建/重命名/删除只在菜单出现、点击即收起。
// 下拉/弹框伸进内容区时经 useOccluder 让 web 视图让位（原生视图绘制在渲染层之上，
// 不让位则下半截被网页盖住），关闭即恢复。
// 全部 no-drag（位于拖拽区内）；颜色取 token；亮暗双主题。

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Command, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { QuickAccess } from './QuickAccess.tsx';
import { useOccluder } from './useOccluder.ts';

/** 占位工作空间列表（纯前端状态；业务接入时换真实数据源，组件不动） */
const WORKSPACES = ['默认', '备选'] as const;

const PILL_CLASS =
  'no-drag inline-flex h-7 min-w-0 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 pl-2 pr-1.5 text-xs text-slate-600 transition-colors hover:border-slate-300 hover:bg-white hover:text-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-white/20 dark:hover:bg-white/10 dark:hover:text-white';
const PILL_OPEN_CLASS =
  'border-slate-300 bg-white text-graphite dark:border-white/20 dark:bg-white/10 dark:text-white';
const MENU_CLASS =
  'absolute left-0 top-full z-20 mt-1 min-w-[180px] rounded-md border border-slate-200 bg-white py-1 shadow-pop dark:border-white/10 dark:bg-graphite-800';
const ROW_CLASS =
  'flex h-7 w-full items-center gap-2 px-2 text-left text-xs text-slate-600 transition-colors hover:bg-slate-100 hover:text-graphite focus-visible:outline-none focus-visible:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white dark:focus-visible:bg-white/10';
const ACTION_CLASS = `${ROW_CLASS} text-slate-500 dark:text-slate-400`;
const ICON_SLOT = 'flex h-4 w-4 shrink-0 items-center justify-center';

function WorkspacePill() {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0); // 占位切换：只动勾选，无持久化
  const rootRef = useRef<HTMLDivElement>(null);

  useOccluder(open); // 菜单伸进内容区时让 web 视图让位，关闭恢复

  // 打开期间：点击外部 / Escape 关闭
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const close = (): void => setOpen(false);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="工作空间"
        title="工作空间（占位，待业务接入）"
        className={`${PILL_CLASS} ${open ? PILL_OPEN_CLASS : ''}`}
        onClick={() => setOpen(value => !value)}
      >
        <Layers size={14} aria-hidden="true" />
        <span className="max-w-[140px] truncate font-medium">工作空间</span>
        <ChevronDown size={13} className="text-slate-400 dark:text-slate-500" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label="工作空间菜单" className={MENU_CLASS}>
          {WORKSPACES.map((name, index) => (
            <button
              key={name}
              type="button"
              role="menuitemradio"
              aria-checked={index === activeIndex}
              title="切换（占位：仅本地勾选）"
              className={ROW_CLASS}
              onClick={() => {
                setActiveIndex(index);
                close();
              }}
            >
              <span className={ICON_SLOT} aria-hidden="true">
                {index === activeIndex && <Check size={14} strokeWidth={2.5} />}
              </span>
              {name}
            </button>
          ))}
          <div className="my-1 border-t border-slate-200 dark:border-white/10" aria-hidden="true" />
          <button type="button" role="menuitem" title="占位，待业务接入" className={ACTION_CLASS} onClick={close}>
            <span className={ICON_SLOT} aria-hidden="true">
              <Plus size={14} />
            </span>
            新建…
          </button>
          <button type="button" role="menuitem" title="占位，待业务接入" className={ACTION_CLASS} onClick={close}>
            <span className={ICON_SLOT} aria-hidden="true">
              <Pencil size={14} />
            </span>
            重命名…
          </button>
          <button
            type="button"
            role="menuitem"
            title="占位，待业务接入"
            className={`${ACTION_CLASS} text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300`}
            onClick={close}
          >
            <span className={ICON_SLOT} aria-hidden="true">
              <Trash2 size={14} />
            </span>
            删除「{WORKSPACES[1]}」
          </button>
        </div>
      )}
    </div>
  );
}

export function TitlebarPills() {
  const [quickOpen, setQuickOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // 关闭后焦点还给触发钮（弹框 unmount 会丢焦点）
  const closeQuick = (): void => {
    setQuickOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className="flex items-center gap-1.5 pl-2">
      <WorkspacePill />
      <button
        ref={triggerRef}
        type="button"
        aria-label="快速访问"
        aria-haspopup="dialog"
        aria-expanded={quickOpen}
        title="快速访问（搜索并执行命令）"
        className={`no-drag flex h-6 w-6 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200 ${
          quickOpen ? 'bg-slate-100 text-graphite dark:bg-white/10 dark:text-white' : ''
        }`}
        onClick={() => setQuickOpen(true)}
      >
        <Command size={13} aria-hidden="true" />
      </button>
      {quickOpen && <QuickAccess onClose={closeQuick} />}
    </div>
  );
}

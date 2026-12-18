// 顶栏占位条（方案 A 选择性复刻 marudesk TitleBar 左组）：
// 两个占位 pill（profile/workspace 语义待业务接入）+ 命令面板入口。
// 下拉用轻量 popover（useState + 点击外部/Esc 关闭），不搬 marudesk 完整 ContextMenu——占位即目的。
// ⚠ 高度约束：菜单向下展开，但 WebContentsView 从 y=CHROME_HEIGHT(108) 起覆盖渲染层——
//   每个菜单最多 2 项（总高须停在 72px 的 chrome 余量内）；将来菜单要加长，
//   需接入"开菜单时隐藏 web 视图"的接缝（marudesk browser:set-occluder 同款）。
// 全部 no-drag（位于拖拽区内）；颜色取 token；亮暗双主题。

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Command, Layers, UserRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface PillSpec {
  id: string;
  label: string;
  icon: LucideIcon;
  /** 占位菜单项（≤2，见文件头高度约束） */
  menuItems: readonly string[];
}

const PILLS: readonly PillSpec[] = [
  { id: 'profile', label: 'Default', icon: UserRound, menuItems: ['占位操作 A', '占位操作 B'] },
  { id: 'workspace', label: '选型', icon: Layers, menuItems: ['占位选项甲', '占位选项乙'] },
];

const PILL_CLASS =
  'no-drag inline-flex h-7 min-w-0 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 pl-2 pr-1.5 text-xs text-slate-600 transition-colors hover:border-slate-300 hover:bg-white hover:text-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-white/20 dark:hover:bg-white/10 dark:hover:text-white';
const PILL_OPEN_CLASS =
  'border-slate-300 bg-white text-graphite dark:border-white/20 dark:bg-white/10 dark:text-white';
const MENU_CLASS =
  'absolute left-0 top-full z-20 mt-1 min-w-[160px] rounded-md border border-slate-200 bg-white py-1 shadow-pop dark:border-white/10 dark:bg-graphite-800';
const MENU_ITEM_CLASS =
  'flex h-7 w-full items-center px-2 text-left text-xs text-slate-600 transition-colors hover:bg-slate-100 hover:text-graphite focus-visible:outline-none focus-visible:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white dark:focus-visible:bg-white/10';

function Pill({ spec }: { spec: PillSpec }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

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

  const Icon = spec.icon;
  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={spec.label}
        title={spec.label}
        className={`${PILL_CLASS} ${open ? PILL_OPEN_CLASS : ''}`}
        onClick={() => setOpen(value => !value)}
      >
        <Icon size={14} aria-hidden="true" />
        <span className="max-w-[140px] truncate font-medium">{spec.label}</span>
        <ChevronDown size={13} className="text-slate-400 dark:text-slate-500" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label={`${spec.label} 菜单`} className={MENU_CLASS}>
          {spec.menuItems.map(item => (
            <button
              key={item}
              type="button"
              role="menuitem"
              className={MENU_ITEM_CLASS}
              onClick={() => setOpen(false)}
            >
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TitlebarPills() {
  const [paletteOpen, setPaletteOpen] = useState(false); // 占位态：仅演示可点，待业务接入
  return (
    <div className="flex items-center gap-1.5 pl-2">
      {PILLS.map(spec => (
        <Pill key={spec.id} spec={spec} />
      ))}
      <button
        type="button"
        aria-label="命令面板（占位）"
        aria-pressed={paletteOpen}
        title="命令面板（占位，待业务接入）"
        className={`no-drag flex h-6 w-6 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200 ${
          paletteOpen ? 'bg-slate-100 text-graphite dark:bg-white/10 dark:text-white' : ''
        }`}
        onClick={() => setPaletteOpen(value => !value)}
      >
        <Command size={13} aria-hidden="true" />
      </button>
    </div>
  );
}

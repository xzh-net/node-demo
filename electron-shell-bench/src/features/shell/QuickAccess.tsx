// 快速访问（⌘ 触发的命令面板式弹框）：效果复刻自参考实现——
// 居中卡片（12vh 顶距 / 512px 宽 / 缩放入场）+ 输入行 + 分组列表（右侧常显提示）+ 底部按键图例。
// 交互：autofocus、↑↓/悬停选中、Enter 执行并关闭、Esc 两层关闭（输入行 + window 兜底）、
// 遮罩点击关闭、子串过滤（label + hint，查询变化重置选中）、选中项滚动可见、关闭后焦点还给触发钮。
// 打开期间经 useOccluder 让 web 视图让位（原生视图绘制在渲染层之上，不让位则卡片被网页盖住）。
// 命令为壳内真实动作；业务命令后续按"数据与骨架分离"（同 rail-items）扩展。

import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Command, History, House, Moon, Plus, SlidersHorizontal, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useSettingsStore } from '../settings/store.ts';
import { reportIpcError } from './errors.ts';
import { useShellStore } from './store.ts';
import { useOccluder } from './useOccluder.ts';

interface QuickCommand {
  id: string;
  group: 'open' | 'action';
  label: string;
  hint: string;
  icon: LucideIcon;
  /** 缺省恒可用；返回 false 时不出现在列表（如无可关标签） */
  enabled?(): boolean;
  run(): void;
}

/** 跳转 feature 路由：走 openFeature（置 hash + 激活或按种子重建，D10） */
function gotoRoute(route: string): void {
  void useShellStore.getState().openFeature(route);
}

const COMMANDS: readonly QuickCommand[] = [
  { id: 'home', group: 'open', label: '打开工作台', hint: '转到工作台', icon: House, run: () => gotoRoute('#/') },
  {
    id: 'settings',
    group: 'open',
    label: '打开设置',
    hint: '外观 / 窗口 / 更新…',
    icon: SlidersHorizontal,
    run: () => gotoRoute('#/settings'),
  },
  { id: 'new-tab', group: 'open', label: '新建标签', hint: '打开新标签页', icon: Plus, run: () => { void useShellStore.getState().openTab().catch(reportIpcError); } },
  {
    id: 'history',
    group: 'open',
    label: '打开历史',
    hint: '新标签查看最近记录',
    icon: History,
    run: () => {
      void useShellStore.getState().openTab().catch(reportIpcError);
    },
  },
  {
    id: 'theme',
    group: 'action',
    label: '切换主题',
    hint: '浅色 ↔ 暗色',
    icon: Moon,
    run: () => {
      const current = useSettingsStore.getState().settings?.appearance.theme;
      void window.shellbench.invoke('settings:update', {
        appearance: { theme: current === 'dark' ? 'light' : 'dark' },
      });
    },
  },
  {
    id: 'close-tab',
    group: 'action',
    label: '关闭当前标签',
    hint: '仅 web 标签可关',
    icon: X,
    enabled: () => {
      const state = useShellStore.getState();
      return state.tabs.some(tab => tab.id === state.activeId && tab.closeable);
    },
    run: () => {
      const state = useShellStore.getState();
      if (state.activeId) void state.closeTab(state.activeId);
    },
  },
];

const GROUP_LABEL: Record<QuickCommand['group'], string> = { open: '打开', action: '操作' };

function Hint({ k, label }: { k: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <kbd className="rounded bg-slate-100 px-1 text-[10px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400">
        {k}
      </kbd>
      <span>{label}</span>
    </span>
  );
}

type Row =
  | { type: 'header'; key: string; group: string }
  | { type: 'item'; key: string; command: QuickCommand; itemIndex: number };

export function QuickAccess({ onClose }: { onClose(): void }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  useOccluder(true); // 挂载即让位，卸载即恢复

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return COMMANDS.filter(command => command.enabled?.() ?? true).filter(
      command =>
        !q || command.label.toLowerCase().includes(q) || command.hint.toLowerCase().includes(q),
    );
  }, [query]);

  const active = Math.min(index, Math.max(0, items.length - 1));

  // 查询变化 → 选中回顶
  useEffect(() => setIndex(0), [query]);
  // 选中项滚动可见（不平滑：命令面板惯例）
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, query]);
  // Esc 兜底（焦点不在输入行时也生效；输入行内已有一层）
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const runActive = (): void => {
    const command = items[active];
    if (!command) return;
    onClose(); // 先关再执行（marudesk 同序）：命令闭包走 getState，不依赖挂载
    command.run();
  };

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setIndex(current => Math.min(current + 1, items.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setIndex(current => Math.max(current - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runActive();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  // Tab 焦点圈禁在弹框内（aria-modal 语义）
  const onDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Tab') return;
    const nodes = event.currentTarget.querySelectorAll<HTMLElement>('input, [role="option"]');
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const rows: Row[] = [];
  let lastGroup: QuickCommand['group'] | null = null;
  items.forEach((command, itemIndex) => {
    if (command.group !== lastGroup) {
      rows.push({ type: 'header', key: `h-${command.group}`, group: GROUP_LABEL[command.group] });
      lastGroup = command.group;
    }
    rows.push({ type: 'item', key: command.id, command, itemIndex });
  });

  return (
    <div
      className="no-drag fixed inset-0 z-[60] flex items-start justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="快速访问"
      onKeyDown={onDialogKeyDown}
    >
      <button
        type="button"
        data-testid="palette-scrim"
        aria-hidden="true"
        tabIndex={-1}
        className="absolute inset-0 cursor-default bg-black/30"
        onClick={onClose}
      />
      <div className="relative mx-4 mt-[12vh] flex max-h-[70vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lifted animate-scale-in focus:outline-none dark:border-white/10 dark:bg-graphite-800">
        {/* 输入行 */}
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-white/10">
          <Command size={14} className="shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
          <input
            role="combobox"
            aria-expanded
            aria-controls="quick-access-list"
            aria-autocomplete="list"
            aria-activedescendant={items[active] ? `quick-opt-${items[active].id}` : undefined}
            autoFocus
            spellCheck={false}
            placeholder="输入命令…"
            className="flex-1 bg-transparent text-[13px] text-graphite outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
          />
        </div>
        {/* 分组列表 */}
        <ul
          ref={listRef}
          id="quick-access-list"
          role="listbox"
          aria-label="命令列表"
          className="min-h-0 flex-1 overflow-y-auto p-1.5"
        >
          {rows.map(row =>
            row.type === 'header' ? (
              <li
                key={row.key}
                role="presentation"
                className="px-2.5 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-slate-400 first:pt-1 dark:text-slate-500"
              >
                {row.group}
              </li>
            ) : (
              <li key={row.key} role="presentation">
                <button
                  type="button"
                  role="option"
                  id={`quick-opt-${row.command.id}`}
                  aria-selected={row.itemIndex === active}
                  data-active={row.itemIndex === active}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors duration-150 ${
                    row.itemIndex === active
                      ? 'bg-slate-100 text-graphite dark:bg-white/10 dark:text-slate-100'
                      : 'text-graphite hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5'
                  }`}
                  onMouseEnter={() => setIndex(row.itemIndex)}
                  onClick={() => {
                    onClose();
                    row.command.run();
                  }}
                >
                  <row.command.icon
                    size={15}
                    className="shrink-0 text-slate-400 dark:text-slate-500"
                    aria-hidden="true"
                  />
                  <span className="truncate text-[13px]">{row.command.label}</span>
                  <span className="ml-auto truncate pl-2 text-xs text-slate-400 dark:text-slate-500">
                    {row.command.hint}
                  </span>
                </button>
              </li>
            ),
          )}
          {items.length === 0 && (
            <li
              role="presentation"
              className="px-3 py-6 text-center text-xs text-slate-400 dark:text-slate-500"
            >
              无匹配命令
            </li>
          )}
        </ul>
        {/* 底部按键图例 */}
        <div className="flex shrink-0 items-center gap-2.5 border-t border-slate-200 px-3 py-1.5 text-xs text-slate-400 dark:border-white/10 dark:text-slate-500">
          <Hint k="↑↓" label="选择" />
          <Hint k="↵" label="执行" />
          <Hint k="esc" label="关闭" />
        </div>
      </div>
    </div>
  );
}

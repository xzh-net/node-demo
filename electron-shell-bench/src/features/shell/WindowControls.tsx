// 自绘窗口按钮（决议 D5 第二步：替换 P0 的 titleBarOverlay 浮层）。
// 状态来自主进程推送（window:maximize-state），初值经 window:is-maximized 查询。
// 图标：lucide 线性图标（与全应用图标语言一致）。

import { Copy, Minus, Square, X } from 'lucide-react';
import { useShellStore } from './store.ts';

const BUTTON_CLASS =
  'flex h-full w-[46px] items-center justify-center text-graphite/70 transition-colors hover:bg-slate-100 hover:text-graphite dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-signal-500/40';
const CLOSE_CLASS =
  'flex h-full w-[46px] items-center justify-center text-graphite/70 transition-colors hover:bg-red-600 hover:text-white dark:text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500/40';

export function WindowControls() {
  const maximized = useShellStore(state => state.maximized);

  return (
    <div className="no-drag flex h-full" data-testid="window-controls">
      <button
        type="button"
        className={BUTTON_CLASS}
        aria-label="最小化"
        onClick={() => void window.shellbench.invoke('window:minimize')}
      >
        <Minus size={14} strokeWidth={2} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={BUTTON_CLASS}
        aria-label={maximized ? '还原' : '最大化'}
        onClick={() => void window.shellbench.invoke('window:maximize')}
      >
        {maximized ? (
          <Copy size={12} strokeWidth={2} aria-hidden="true" />
        ) : (
          <Square size={12} strokeWidth={2} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        className={CLOSE_CLASS}
        aria-label="关闭"
        onClick={() => void window.shellbench.invoke('window:close')}
      >
        <X size={14} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}

// 自绘窗口按钮（决议 D5 第二步：替换 P0 的 titleBarOverlay 浮层）。
// 状态来自主进程推送（window:maximize-state），初值经 window:is-maximized 查询。

import { useShellStore } from './store.ts';

function MinimizeIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M0 5h10" stroke="currentColor" strokeWidth="1" fill="none" />
    </svg>
  );
}

function MaximizeIcon({ maximized }: { maximized: boolean }) {
  return maximized ? (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <rect x="0.5" y="2.5" width="7" height="7" stroke="currentColor" strokeWidth="1" fill="none" />
      <path d="M2.5 2.5V0.5H9.5V7.5H7.5" stroke="currentColor" strokeWidth="1" fill="none" />
    </svg>
  ) : (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <rect x="0.5" y="0.5" width="9" height="9" stroke="currentColor" strokeWidth="1" fill="none" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M0 0l10 10M10 0L0 10" stroke="currentColor" strokeWidth="1" fill="none" />
    </svg>
  );
}

const BUTTON_CLASS =
  'flex h-full w-[46px] items-center justify-center text-slate-600 transition-colors hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700';
const CLOSE_CLASS =
  'flex h-full w-[46px] items-center justify-center text-slate-600 transition-colors hover:bg-red-600 hover:text-white dark:text-slate-300';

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
        <MinimizeIcon />
      </button>
      <button
        type="button"
        className={BUTTON_CLASS}
        aria-label={maximized ? '还原' : '最大化'}
        onClick={() => void window.shellbench.invoke('window:maximize')}
      >
        <MaximizeIcon maximized={maximized} />
      </button>
      <button
        type="button"
        className={CLOSE_CLASS}
        aria-label="关闭"
        onClick={() => void window.shellbench.invoke('window:close')}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

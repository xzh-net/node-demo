// 地址栏（P1）：前进/后退/刷新 + 地址输入。
// 输入归一化在主进程 browser-nav.ts（唯一规则源）；本组件只负责采集与状态展示。
// 激活的是 feature 标签时输入框清空——回车会开新标签（浏览器惯例）。

import { useEffect, useState } from 'react';
import { useShellStore } from './store.ts';

export function Navbar() {
  const activeTab = useShellStore(state =>
    state.tabs.find(tab => tab.id === state.activeId) ?? null,
  );
  const navigate = useShellStore(state => state.navigate);
  const back = useShellStore(state => state.back);
  const forward = useShellStore(state => state.forward);
  const reload = useShellStore(state => state.reload);

  const isWeb = activeTab?.kind === 'web';
  const [input, setInput] = useState('');

  // 跟随激活标签的地址（外部导航、后退前进都会同步回输入框）
  useEffect(() => {
    setInput(isWeb ? (activeTab?.url ?? '') : '');
  }, [activeTab?.url, isWeb]);

  const submit = (): void => {
    const value = input.trim();
    if (!value) return;
    void navigate(value).catch((error: unknown) => {
      window.alert(String(error).replace(/^Error:\s*/, ''));
    });
  };

  const buttonClass =
    'flex h-7 w-7 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-800 disabled:opacity-30 disabled:hover:bg-transparent dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200';

  return (
    <div
      className="flex h-[36px] shrink-0 items-center gap-1.5 border-b border-slate-200 bg-white px-2 dark:border-slate-700 dark:bg-slate-800"
      data-testid="navbar"
    >
      <button
        type="button"
        aria-label="后退"
        className={buttonClass}
        disabled={!isWeb || !activeTab?.canGoBack}
        onClick={() => void back()}
      >
        ←
      </button>
      <button
        type="button"
        aria-label="前进"
        className={buttonClass}
        disabled={!isWeb || !activeTab?.canGoForward}
        onClick={() => void forward()}
      >
        →
      </button>
      <button
        type="button"
        aria-label="刷新"
        className={buttonClass}
        disabled={!isWeb}
        onClick={() => void reload()}
      >
        {activeTab?.loading ? '×' : '⟳'}
      </button>

      <input
        type="text"
        aria-label="地址栏"
        spellCheck={false}
        placeholder={isWeb ? '输入地址或搜索…' : '输入地址打开新标签，或搜索…'}
        className="h-7 flex-1 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs text-slate-700 outline-none transition-colors focus:border-sky-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
        value={input}
        onChange={event => setInput(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') submit();
        }}
      />
    </div>
  );
}

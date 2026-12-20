// 地址栏（P1）：前进/后退/刷新 + 地址输入。
// 输入归一化在主进程 browser-nav.ts（唯一规则源）；本组件只负责采集与状态展示。
// 激活的是 feature 标签时输入框清空——回车会开新标签（浏览器惯例）。
// 视觉：地址输入用等宽字体（地址即代码），图标全部 lucide 线性图标。

import { ArrowLeft, ArrowRight, Loader2, RotateCw } from 'lucide-react';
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
  // 设置标签无地址输入功能（D10）：导航按钮保留（对 feature 本就禁用），地址输入整条移除
  const showAddressInput = !(activeTab?.kind === 'feature' && activeTab.route === '#/settings');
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
    'flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-graphite disabled:opacity-30 disabled:hover:bg-transparent dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40';

  return (
    <div
      className="flex h-full items-center gap-1.5 border-b border-slate-200/80 bg-white px-2 dark:border-white/10 dark:bg-graphite-800"
      data-testid="navbar"
    >
      <button type="button" aria-label="后退" className={buttonClass} disabled={!isWeb || !activeTab?.canGoBack} onClick={() => void back()}>
        <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
      </button>
      <button type="button" aria-label="前进" className={buttonClass} disabled={!isWeb || !activeTab?.canGoForward} onClick={() => void forward()}>
        <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
      </button>
      <button type="button" aria-label="刷新" className={buttonClass} disabled={!isWeb} onClick={() => void reload()}>
        {activeTab?.loading ? (
          <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
        ) : (
          <RotateCw size={15} strokeWidth={2} aria-hidden="true" />
        )}
      </button>

      {showAddressInput && (
        <input
          type="text"
          aria-label="地址栏"
          spellCheck={false}
          placeholder={isWeb ? '输入地址或搜索…' : '输入地址打开新标签，或搜索…'}
          className="h-7 flex-1 rounded-md border border-slate-200 bg-mist px-3 font-mono text-xs text-graphite outline-none transition-all placeholder:font-sans placeholder:text-slate-400 focus:border-signal-500 focus:ring-2 focus:ring-signal-500/15 dark:border-white/10 dark:bg-graphite-900 dark:text-slate-200 dark:placeholder:text-slate-500"
          value={input}
          onChange={event => setInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') submit();
          }}
        />
      )}
    </div>
  );
}

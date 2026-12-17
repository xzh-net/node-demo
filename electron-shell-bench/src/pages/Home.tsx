// 首页：工具欢迎页（极简居中）。
// 职责只有两件：迎接 + 给出路（新建标签 / 设置）。
// 不放任何参数展示与演示内容——这是欢迎页，不是自检面板。

import { useEffect, useState } from 'react';
import { Logo } from '../components/Logo.tsx';
import { useShellStore } from '../features/shell/store.ts';

export default function HomePage() {
  const openTab = useShellStore(state => state.openTab);
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    window.shellbench
      .invoke('app:info')
      .then(info => setVersion(info.version))
      .catch(() => undefined);
  }, []);

  // 错误处理与 TabBar 的新建标签同款（满标签等失败 → 控制台 + 提示，不吞）
  const handleNewTab = (): void => {
    void openTab().catch((error: unknown) => {
      console.error('[shellbench] 新建标签失败：', error);
      window.alert(String(error).replace(/^Error:\s*/, ''));
    });
  };

  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 p-6 text-center">
      <Logo size={72} />

      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-graphite dark:text-white">
          ShellBench
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          通用 Electron 桌面应用壳
        </p>
      </div>

      <div className="flex gap-3">
        <button
          type="button"
          className="rounded-md bg-signal-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-signal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40"
          onClick={handleNewTab}
        >
          新建标签
        </button>
        <a
          href="#/settings"
          className="rounded-md border border-slate-200 bg-white px-5 py-2 text-sm font-medium text-slate-600 transition-colors hover:border-signal-500 hover:text-signal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 dark:border-white/10 dark:bg-graphite-800 dark:text-slate-300 dark:hover:border-signal-500 dark:hover:text-signal-400"
        >
          设置
        </a>
      </div>

      <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
        v{version ?? '—'} · 壳就绪
      </p>
    </div>
  );
}

// 空白新标签「最近」面板（D20）：浏览历史列表（history:list），点击即导航。
// - 样式（2026-12-22 用户截图裁定）：左对齐单列；头部纯文本「最近」（去时钟图标）；
//   条目单行 `标题 - 去scheme URL`（title 空则仅 URL）；首字母方块图标
//   （CSP `img-src 'self'` 不拉外站 favicon——与 TabBar 同策略）
// - 视图让位：空白 web 标签的 WebContentsView 由 tab-host.sync 隐藏，本面板占内容区
// - 空态「暂无浏览记录」；数据唯一来源 = 主进程 HistoryStore

import { useEffect, useState } from 'react';
import type { HistoryEntry } from '../../../shared/history.ts';
import { reportIpcError } from './errors.ts';
import { useShellStore } from './store.ts';

export function RecentPanel() {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const navigate = useShellStore(state => state.navigate);

  useEffect(() => {
    const fetchRecent = (): void => {
      void window.shellbench
        .invoke('history:list', 20)
        .then(result => setEntries((result as { entries: HistoryEntry[] }).entries))
        .catch(reportIpcError);
    };
    fetchRecent();
    // 清除历史等变更 → 实时刷新（菜单类消费方各自打开时拉取，无需此事件）
    const dispose = window.shellbench.on('history:changed', fetchRecent);
    return dispose;
  }, []);

  return (
    <div className="mx-auto max-w-3xl px-6 py-8" data-testid="recent-panel">
      <h2 className="mb-3 text-xs font-medium text-slate-400 dark:text-slate-500">最近</h2>
      {entries === null ? null : entries.length === 0 ? (
        <p className="text-sm text-slate-400 dark:text-slate-500">暂无浏览记录</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {entries.map(entry => {
            const urlNoScheme = entry.url.replace(/^https?:\/\//, '');
            const primary = entry.title || urlNoScheme;
            return (
              <li key={entry.url}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/5"
                  onClick={() => void navigate(entry.url)}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-graphite text-[10px] font-bold text-white dark:bg-white dark:text-graphite">
                    {primary.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-graphite dark:text-slate-200">
                    {entry.title ? `${entry.title} - ${urlNoScheme}` : urlNoScheme}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

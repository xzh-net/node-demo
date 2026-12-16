// 静态页 1：壳能力自检面板。
// 三个演示点：app:info（壳信息读取）、app:ping（IPC 往返延迟）、
// settings 读写（与设置页共享同一镜像 store）。页面本身没有业务——
// 它证明壳的通信链路是通的。

import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppInfo } from '../../shared/ipc-map.ts';
import type { Theme } from '../../shared/settings.ts';
import { useSettingsStore } from '../features/settings/store.ts';

const THEMES: readonly Theme[] = ['light', 'dark', 'system'];
const THEME_LABELS: Record<Theme, string> = { light: '浅色', dark: '深色', system: '跟随系统' };

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
      {children}
    </section>
  );
}

export default function HomePage() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [latency, setLatency] = useState<number | null>(null);
  const [measuring, setMeasuring] = useState(false);

  const settings = useSettingsStore(state => state.settings);
  const update = useSettingsStore(state => state.update);

  useEffect(() => {
    window.shellbench
      .invoke('app:info')
      .then(setInfo)
      .catch((error: unknown) => setInfoError(String(error)));
  }, []);

  const measureLatency = useCallback(async () => {
    setMeasuring(true);
    try {
      const samples: number[] = [];
      for (let index = 0; index < 5; index += 1) {
        const sentAt = performance.now();
        await window.shellbench.invoke('app:ping', sentAt);
        samples.push(performance.now() - sentAt);
      }
      setLatency(samples.reduce((sum, value) => sum + value, 0) / samples.length);
    } finally {
      setMeasuring(false);
    }
  }, []);

  const updateTheme = useCallback(
    (theme: Theme) => {
      void update({ appearance: { theme } }).catch(() => undefined);
    },
    [update],
  );

  return (
    <div className="mx-auto grid max-w-3xl gap-4 p-6">
      <header>
        <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">壳能力自检</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          此页为静态展示页，用于验证 IPC、设置与事件链路均正常。
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card title="应用信息（app:info）">
          {infoError ? (
            <p className="text-sm text-red-600 dark:text-red-400">{infoError}</p>
          ) : info ? (
            <dl className="space-y-1.5 text-sm">
              {(
                [
                  ['名称', info.name],
                  ['版本', info.version],
                  ['平台', info.platform],
                  ['Electron', info.electron],
                  ['Chromium', info.chrome],
                  ['Node', info.node],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200">{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-slate-400">读取中…</p>
          )}
        </Card>

        <Card title="IPC 往返延迟（app:ping ×5）">
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={measuring}
              className="rounded bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-white"
              onClick={() => void measureLatency()}
            >
              {measuring ? '测量中…' : '开始测量'}
            </button>
            {latency !== null && (
              <span className="font-mono text-sm text-emerald-600 dark:text-emerald-400">
                平均 {latency.toFixed(2)} ms
              </span>
            )}
          </div>
          <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
            渲染进程 → preload → 主进程 → 渲染进程 的完整往返耗时。
          </p>
        </Card>

        <Card title="设置读写（settings:update）">
          <div className="flex gap-2">
            {THEMES.map(theme => (
              <button
                key={theme}
                type="button"
                className={`rounded border px-3 py-1.5 text-sm ${
                  settings?.appearance.theme === theme
                    ? 'border-slate-800 bg-slate-800 text-white dark:border-slate-200 dark:bg-slate-200 dark:text-slate-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300'
                }`}
                onClick={() => updateTheme(theme)}
              >
                {THEME_LABELS[theme]}
              </button>
            ))}
          </div>
          <pre className="mt-3 overflow-auto rounded bg-slate-50 p-2 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">
            {settings ? JSON.stringify(settings, null, 2) : '读取中…'}
          </pre>
          <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
            修改会落盘到 userData/shellbench-settings.json，并经 settings:changed 回推（改主题即见暗色生效）。
          </p>
        </Card>

        <Card title="当前路由">
          <p className="font-mono text-sm text-slate-700 dark:text-slate-300">
            {window.location.hash || '#/'}
          </p>
          <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
            单文档 hash 路由（决议 D2）——点击顶部「关于 / 设置」验证页面切换。
          </p>
        </Card>
      </div>
    </div>
  );
}

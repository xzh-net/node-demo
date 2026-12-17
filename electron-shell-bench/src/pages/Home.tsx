// 静态页 1：壳能力自检面板。
// 三个演示点：app:info（壳信息读取）、app:ping（IPC 往返延迟）、
// settings 读写（与设置页共享同一镜像 store）。页面本身没有业务——
// 它证明壳的通信链路是通的。
// 视觉（方案 A）：仪表台——石墨蓝身份带 + 琥珀延迟大读数 + 通道名等宽眉标。

import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppInfo } from '../../shared/ipc-map.ts';
import type { Theme } from '../../shared/settings.ts';
import { useSettingsStore } from '../features/settings/store.ts';
import { Logo } from '../components/Logo.tsx';

const THEMES: readonly Theme[] = ['light', 'dark', 'system'];
const THEME_LABELS: Record<Theme, string> = { light: '浅色', dark: '深色', system: '跟随系统' };

function Card({
  title,
  channel,
  children,
}: {
  title: string;
  channel?: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-card dark:border-white/10 dark:bg-graphite-800 dark:shadow-card-dark">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-graphite dark:text-slate-100">{title}</h2>
        {channel && (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-slate-500 dark:bg-white/10 dark:text-slate-400">
            {channel}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col">{children}</div>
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

  const settingsRows: ReadonlyArray<[string, string]> = settings
    ? [
        ['version', String(settings.version)],
        ['theme', settings.appearance.theme],
        ['closeBehavior', settings.window.closeBehavior],
        ['autoCheck', String(settings.update.autoCheck)],
        ['homepage', settings.browser.homepage],
        ['maxTabs', String(settings.browser.maxTabs)],
        ['newTab', settings.shortcuts.newTab],
      ]
    : [];

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      {/* 身份带：品牌 + 版本 + 就绪指示（仪表台的"开机自检条"） */}
      <header className="flex items-center gap-4 rounded-xl bg-graphite px-5 py-4 text-white shadow-card">
        <Logo size={38} />
        <div className="min-w-0">
          <h1 className="text-base font-semibold tracking-tight">壳能力自检</h1>
          <p className="mt-0.5 text-xs text-white/60">
            静态展示页——验证 IPC、设置与事件链路均正常
          </p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-3">
          <span className="rounded-md border border-white/15 bg-white/5 px-2 py-1 font-mono text-[11px] text-white/80">
            {info ? `v${info.version}` : 'v—'}
          </span>
          <span className="flex items-center gap-1.5 text-xs text-white/70">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
            壳就绪
          </span>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card title="应用信息" channel="app:info">
          {infoError ? (
            <p className="text-sm text-red-600 dark:text-red-400">{infoError}</p>
          ) : info ? (
            <dl className="space-y-2 text-sm">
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
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-3 border-b border-dotted border-slate-200 pb-1.5 last:border-b-0 last:pb-0 dark:border-white/10"
                >
                  <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
                  <dd className="truncate font-mono text-[13px] font-medium tabular-nums text-graphite dark:text-slate-200">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-slate-400">读取中…</p>
          )}
        </Card>

        <Card title="IPC 往返延迟" channel="app:ping ×5">
          {/* 仪表读数：琥珀大数字 = 本页的视觉签名；未测量时呈归零暗态 */}
          <div className="flex items-end gap-2">
            <span
              className={`font-mono text-[44px] font-semibold leading-none tabular-nums ${
                latency !== null ? 'text-readout' : 'text-readout/35'
              }`}
            >
              {latency !== null ? latency.toFixed(2) : '0.00'}
            </span>
            <span className="pb-1.5 font-mono text-sm text-slate-400 dark:text-slate-500">ms</span>
          </div>
          <button
            type="button"
            disabled={measuring}
            className="mt-4 self-start rounded-md bg-signal-600 px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-signal-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40"
            onClick={() => void measureLatency()}
          >
            {measuring ? '测量中…' : '开始测量'}
          </button>
          <p className="mt-auto pt-3 text-xs leading-relaxed text-slate-400 dark:text-slate-500">
            渲染进程 → preload → 主进程 → 渲染进程 的完整往返耗时；数值异常即壳通道有恙。
          </p>
        </Card>

        <Card title="设置读写" channel="settings:update">
          <div className="mb-3 flex gap-1.5">
            {THEMES.map(theme => (
              <button
                key={theme}
                type="button"
                className={`rounded-md border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 ${
                  settings?.appearance.theme === theme
                    ? 'border-signal-600 bg-signal-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-white/10 dark:bg-graphite-900 dark:text-slate-300'
                }`}
                onClick={() => updateTheme(theme)}
              >
                {THEME_LABELS[theme]}
              </button>
            ))}
          </div>
          {settings ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              {settingsRows.map(([path, value]) => (
                <div key={path} className="flex items-baseline justify-between gap-2 text-[11px]">
                  <dt className="font-mono text-slate-400 dark:text-slate-500">{path}</dt>
                  <dd className="max-w-28 truncate font-mono font-medium text-signal-700 dark:text-signal-400">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-slate-400">读取中…</p>
          )}
          <p className="mt-auto pt-3 text-xs leading-relaxed text-slate-400 dark:text-slate-500">
            修改即时落盘到 userData 并经 settings:changed 回推；切主题即见明暗生效。
          </p>
        </Card>

        <Card title="当前路由" channel="hash-route">
          <div className="font-mono text-2xl font-semibold text-signal-600 dark:text-signal-400">
            {window.location.hash || '#/'}
          </div>
          <div className="mt-3 flex gap-1.5">
            {(
              [
                ['#/', '首页'],
                ['#/about', '关于'],
                ['#/settings', '设置'],
              ] as const
            ).map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 transition-colors hover:border-signal-500 hover:text-signal-700 dark:border-white/10 dark:bg-graphite-900 dark:text-slate-300 dark:hover:border-signal-500 dark:hover:text-signal-400"
              >
                {label}
              </a>
            ))}
          </div>
          <p className="mt-auto pt-3 text-xs leading-relaxed text-slate-400 dark:text-slate-500">
            单文档 hash 路由（决议 D2）——页面切换不离开入口文档，导航钉死策略下唯一合法的跳转方式。
          </p>
        </Card>
      </div>
    </div>
  );
}

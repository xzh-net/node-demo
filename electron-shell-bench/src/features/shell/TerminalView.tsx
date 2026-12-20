// 终端视图（D12）：xterm.js 渲染，数据经 term:data 事件由主进程 node-pty 推送。
// 每标签一个实例，父级 keep-alive（display 切换不卸载）→ 订阅与屏幕缓冲不丢。
// 首屏输出不丢的顺序保证：先订阅 term:data，再 term:spawn（pty 此刻才开始吐数据）。
// 聚焦与渲染（修复"打开终端不好用"）：激活即 focus（打开与切回标签都直接可打字）；
// 数据写入完成即 refresh 强制绘制——后台/未聚焦窗口的 rAF 节流会拖延 DOM 渲染行
// （实测空白数秒，点击后才刷出）。
// 配色按主题适配（D15）：palette 见 terminal-theme.ts（token 单一来源），
// keep-alive 实例随 settings 主题热切换 options.theme（viewport 背景即时跟随）。

import { useEffect, useMemo, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { useSettingsStore } from '../settings/store.ts';
import { resolveDark, terminalPalette } from './terminal-theme.ts';

export function TerminalView({ tabId, active }: { tabId: string; active: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);

  const theme = useSettingsStore(state => state.settings?.appearance.theme);
  // 深色语义与 App 的 html class 一致：只随 theme 值重算，system 不即时跟进（全 app 同语义）
  const dark = useMemo(
    () => resolveDark(theme, window.matchMedia('(prefers-color-scheme: dark)').matches),
    [theme],
  );
  const palette = useMemo(() => terminalPalette(dark), [dark]);
  // 创建期取当前主题：effect 晚于绘制一帧，直接读 ref 免浅色首帧黑底闪现
  const darkRef = useRef(dark);
  darkRef.current = dark;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new Terminal({
      fontSize: 13,
      fontFamily: 'Cascadia Code, Consolas, ui-monospace, monospace',
      cursorBlink: true,
      // rows 镜像屏文本（e2e 可断言 + 屏幕阅读器可用；DOM 渲染不受影响）
      screenReaderMode: true,
      theme: terminalPalette(darkRef.current).xterm,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    fit.fit();
    termRef.current = term;

    // 顺序关键：先订阅、后 spawn（见文件头注释）
    const disposeData = window.shellbench.on('term:data', payload => {
      if (payload.tabId !== tabId) return;
      // 写入完成即强制绘制；300ms 后 rows 仍空且焦点在本终端 → 自愈：
      // RenderDebouncer 的帧 id 可能因"首刷落在窗口未显示阶段"悬空（后续 refresh 全部早退），
      // blur/focus 走 handleBlur 的全量直绘绕开 debouncer（健康路径 rows 非空 → 不触发）
      term.write(payload.data, () => {
        term.refresh(0, term.rows - 1);
        window.setTimeout(() => {
          const rows = container.querySelector('.xterm-rows');
          if ((rows?.textContent ?? '').trim().length === 0 && container.contains(document.activeElement)) {
            term.blur();
            term.focus();
          }
        }, 300);
      });
    });

    // 帧交付握手：等 rAF 连续两次触发再 spawn——首刷的 rAF 若落在窗口未显示阶段
    // 会被 Chromium 丢弃，RenderDebouncer 帧 id 悬空 → 绘制死锁（实测 rows 恒空）
    const waitForFrames = (count: number): Promise<void> =>
      new Promise(resolve => {
        let seen = 0;
        const tick = (): void => {
          if (++seen >= count) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    void (async () => {
      await waitForFrames(2);
      await window.shellbench
        .invoke('term:spawn', { tabId, cols: term.cols, rows: term.rows })
        .catch(() => undefined);
    })();

    const inputDisposable = term.onData(data => {
      void window.shellbench.invoke('term:input', { tabId, data }).catch(() => undefined);
    });

    // 尺寸同步：窗口缩放与标签切换回显时 fit；隐藏中（display:none）跳过
    const reportResize = (): void => {
      if (!container.isConnected || container.offsetParent === null) return;
      fit.fit();
      void window.shellbench
        .invoke('term:resize', { tabId, cols: term.cols, rows: term.rows })
        .catch(() => undefined);
    };
    const observer = new ResizeObserver(reportResize);
    observer.observe(container);

    return () => {
      disposeData();
      inputDisposable.dispose();
      observer.disconnect();
      term.dispose();
      termRef.current = null;
      // pty 不在此杀：关标签走 tabs:close → 主进程 kill；重挂由 term:spawn 重入保护
    };
  }, [tabId]);

  // 主题热切换：keep-alive 实例不重建，直接换 options.theme
  // （xterm 经 onChangeColors 把背景写进 .xterm-viewport，即时跟随）
  useEffect(() => {
    if (termRef.current) termRef.current.options.theme = palette.xterm;
  }, [palette]);

  // 激活即聚焦（打开新标签与切回标签都覆盖）：直接可打字 + 触发首帧渲染
  useEffect(() => {
    if (active) termRef.current?.focus();
  }, [active]);

  return (
    <div
      ref={containerRef}
      data-testid={`terminal-${tabId}`}
      className={`h-full w-full p-1 ${palette.containerClass}`}
    />
  );
}

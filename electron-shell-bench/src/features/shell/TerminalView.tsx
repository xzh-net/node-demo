// 终端视图（D12）：xterm.js 渲染，数据经 term:data 事件由主进程 node-pty 推送。
// 每标签一个实例，父级 keep-alive（display 切换不卸载）→ 订阅与屏幕缓冲不丢。
// 首屏输出不丢的顺序保证：先订阅 term:data，再 term:spawn（pty 此刻才开始吐数据）。
// 聚焦与渲染（修复"打开终端不好用"）：激活即 focus（打开与切回标签都直接可打字）；
// 数据写入完成按帧合并强制绘制（高频输出不刷 repaint 风暴）——后台/未聚焦窗口的
// rAF 节流会拖延 DOM 渲染行（实测空白数秒，点击后才刷出）；rows 仍空时 300ms 自愈。
// 配色按主题适配（D15）：palette 见 terminal-theme.ts（token 单一来源），
// keep-alive 实例随 settings 主题热切换 options.theme；底色由容器类驱动
// （xterm 不把主题底写进 .xterm-viewport，viewport 已透明化——见 index.css）。

import { useEffect, useMemo, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { useSettingsStore } from '../settings/store.ts';
import { reportIpcError } from './errors.ts';
import { resolveDark, terminalPalette } from './terminal-theme.ts';

// 内置字体栈与默认字号（构造期与热更新共用单一来源——D18 设置为空串时的回退）
const DEFAULT_FONT_FAMILY = 'Cascadia Code, Consolas, ui-monospace, monospace';
const DEFAULT_FONT_SIZE = 13;

export function TerminalView({ tabId, active }: { tabId: string; active: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);

  const theme = useSettingsStore(state => state.settings?.appearance.theme);
  const surfacePalette = useSettingsStore(state => state.settings?.appearance.palette);
  // 深色语义与 App 的 html class 一致：只随 theme 值重算，system 不即时跟进（全 app 同语义）
  const dark = useMemo(
    () => resolveDark(theme, window.matchMedia('(prefers-color-scheme: dark)').matches),
    [theme],
  );
  // 终审 Important#3：xterm 底/字随整机调色板（容器 bg-graphite 走 var 已跟随，xterm 只吃 hex）
  const palette = useMemo(() => terminalPalette(dark, surfacePalette ?? 'graphite'), [
    dark,
    surfacePalette,
  ]);
  const terminal = useSettingsStore(state => state.settings?.terminal);
  // 创建期取当前主题：effect 晚于绘制一帧，直接读 ref 免浅色首帧黑底闪现
  const darkRef = useRef(dark);
  darkRef.current = dark;

  // 字体热切换（D18，同 theme 的 keep-alive 模式）：options 变更即生效，实例不重建
  useEffect(() => {
    if (!termRef.current || !terminal) return;
    termRef.current.options.fontFamily = terminal.fontFamily || DEFAULT_FONT_FAMILY;
    termRef.current.options.fontSize = terminal.fontSize || DEFAULT_FONT_SIZE;
  }, [terminal]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // 创建期读设置（2026-12-22 用户反馈修复）：本 effect 与上面的热更新 effect 挂载时
    // 按声明序执行——热更新先跑但 termRef 尚空（早退），随后这里才建实例；若构造写死
    // 默认值而 terminal 引用此后不再变化，新终端永远停在13。故构造即取当前设置
    //（getState 取最新值，避免闭包过期；设置晚到时仍由上面的热更新 effect 接管）。
    const termCfg = useSettingsStore.getState().settings?.terminal;
    const term = new Terminal({
      fontSize: termCfg?.fontSize || DEFAULT_FONT_SIZE,
      fontFamily: termCfg?.fontFamily || DEFAULT_FONT_FAMILY,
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

    // 按帧合并的强制绘制（数据回调里直接 refresh 会在高频输出时形成 repaint 风暴）
    let paintScheduled = false;
    const schedulePaint = (): void => {
      if (paintScheduled) return;
      paintScheduled = true;
      requestAnimationFrame(() => {
        paintScheduled = false;
        term.refresh(0, term.rows - 1);
      });
    };
    // effect 清理标记：StrictMode 双挂载 / HMR 重挂时，首个实例的 spawn 链不再发起
    let disposed = false;

    // 顺序关键：先订阅、后 spawn（见文件头注释）
    const disposeData = window.shellbench.on('term:data', payload => {
      if (payload.tabId !== tabId) return;
      term.write(payload.data, () => {
        // 强制绘制按帧合并：高频输出（大文件灌入）不每 chunk 全量 repaint
        schedulePaint();
        // 自愈只在「无行可绘」（绘制死锁特征）时挂：300ms 后 rows 仍空且焦点在本终端
        // → blur/focus 走 handleBlur 的全量直绘绕开 debouncer（健康路径不产生定时器）
        const rows = container.querySelector('.xterm-rows');
        if ((rows?.textContent ?? '').trim().length !== 0) return;
        window.setTimeout(() => {
          const now = container.querySelector('.xterm-rows');
          if ((now?.textContent ?? '').trim().length === 0 && container.contains(document.activeElement)) {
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
      // effect 已清理（StrictMode 双挂载 / HMR 重挂）：不再 spawn，避免多余 pty 抖动
      if (disposed) return;
      // spawn 失败（shell 设置无效等）→ 统一反馈，不再静默空白（评审）
      await window.shellbench
        .invoke('term:spawn', { tabId, cols: term.cols, rows: term.rows })
        .catch(reportIpcError);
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
      disposed = true;
      disposeData();
      inputDisposable.dispose();
      observer.disconnect();
      term.dispose();
      termRef.current = null;
      // pty 不在此杀：关标签走 tabs:close → 主进程 kill；重挂由 term:spawn 重入保护
    };
  }, [tabId]);

  // 主题热切换：keep-alive 实例不重建，直接换 options.theme（底色由容器类驱动）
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

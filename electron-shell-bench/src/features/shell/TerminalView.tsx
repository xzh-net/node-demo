// 终端视图（D12）：xterm.js 渲染，数据经 term:data 事件由主进程 node-pty 推送。
// 每标签一个实例，父级 keep-alive（display 切换不卸载）→ 订阅与屏幕缓冲不丢。
// 首屏输出不丢的顺序保证：先订阅 term:data，再 term:spawn（pty 此刻才开始吐数据）。
// 主题色取 tailwind token（xterm 需 hex 值，从 config 单一来源读，不散落硬编码）。

import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import tailwindConfig from '../../../tailwind.config.ts';

const colors = (tailwindConfig.theme?.extend?.colors ?? {}) as Record<string, unknown>;
const graphite = (colors.graphite as { DEFAULT: string }).DEFAULT;

export function TerminalView({ tabId }: { tabId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new Terminal({
      fontSize: 13,
      fontFamily: 'Cascadia Code, Consolas, ui-monospace, monospace',
      cursorBlink: true,
      // rows镜像屏文本（e2e 可断言 + 屏幕阅读器可用；canvas 渲染不受影响）
      screenReaderMode: true,
      theme: { background: graphite, foreground: '#E2E8F0' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    fit.fit();

    // 顺序关键：先订阅、后 spawn（见文件头注释）
    const disposeData = window.shellbench.on('term:data', payload => {
      if (payload.tabId === tabId) term.write(payload.data);
    });
    void window.shellbench
      .invoke('term:spawn', { tabId, cols: term.cols, rows: term.rows })
      .catch(() => undefined);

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
      // pty 不在此杀：关标签走 tabs:close → 主进程 kill；重挂由 term:spawn 重入保护
    };
  }, [tabId]);

  return (
    <div
      ref={containerRef}
      data-testid={`terminal-${tabId}`}
      className="h-full w-full bg-graphite p-1"
    />
  );
}

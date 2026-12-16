// 窗口状态持久化（I/O 层）：读时 sanitize + 越界修复，写时防抖 + 原子落盘。
// 纯逻辑在 window-state-core.ts（单测覆盖），本文件只做 Electron 接线。

import { BrowserWindow, screen } from 'electron';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app } from 'electron';
import { atomicWriteFile } from './fs-safe.ts';
import { logWarn } from './logging.ts';
import {
  fitToDisplays,
  sanitizeWindowState,
  type DisplayArea,
  type WindowBounds,
} from './window-state-core.ts';

const FILE_NAME = 'shellbench-window.json';
const SAVE_DEBOUNCE_MS = 400;

const DEFAULT_BOUNDS: WindowBounds = { width: 1280, height: 800, maximized: false };

function stateFilePath(): string {
  return join(app.getPath('userData'), FILE_NAME);
}

function currentDisplays(): DisplayArea[] {
  return screen.getAllDisplays().map(display => display.workArea);
}

export async function loadWindowState(): Promise<WindowBounds> {
  try {
    const text = await readFile(stateFilePath(), 'utf8');
    const sanitized = sanitizeWindowState(JSON.parse(text), DEFAULT_BOUNDS);
    return fitToDisplays(sanitized, currentDisplays());
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      logWarn('window-state', `窗口状态不可读，使用默认值：${String(error)}`);
    }
    return { ...DEFAULT_BOUNDS };
  }
}

/** 跟踪窗口变化并落盘；返回停止跟踪的函数（窗口 closed 时调用）。 */
export function trackWindowState(window: BrowserWindow): () => void {
  let timer: NodeJS.Timeout | null = null;
  let stopped = false;

  const persist = (): void => {
    if (stopped || window.isDestroyed()) return;
    const normal = window.getNormalBounds(); // 最大化时记录"还原后"的尺寸
    const bounds: WindowBounds = {
      x: normal.x,
      y: normal.y,
      width: normal.width,
      height: normal.height,
      maximized: window.isMaximized(),
    };
    void atomicWriteFile(stateFilePath(), JSON.stringify(bounds, null, 2)).catch(error => {
      logWarn('window-state', String(error));
    });
  };

  const schedule = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(persist, SAVE_DEBOUNCE_MS);
  };

  const persistNow = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
    persist();
  };

  window.on('resize', schedule);
  window.on('move', schedule);
  window.on('maximize', persistNow);
  window.on('unmaximize', persistNow);
  window.on('close', persistNow);

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    window.removeListener('resize', schedule);
    window.removeListener('move', schedule);
    window.removeListener('maximize', persistNow);
    window.removeListener('unmaximize', persistNow);
    window.removeListener('close', persistNow);
  };
}

// 窗口创建与安全接线（壳标准件）。
// 职责：无边框窗口（frame:false，P1 起由自绘 WindowControls 承担窗口按钮）、
// 持久化尺寸接入、确定性揭示（三路兜底 + splash 关闭）、CSP 动态注入、
// 导航钉死、外链白名单、渲染崩溃兜底、最大化状态推送、窗口域 IPC。

import { app, BrowserWindow, session } from 'electron';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addTrustedPathname, setTrustedEntryUrl } from './ipc/authorize.ts';
import { defineHandler } from './ipc/define-handler.ts';
import { logError, logInfo } from './logging.ts';
import { openExternalSafely } from './safe-open.ts';
import { trackWindowState } from './window-state.ts';
import type { WindowBounds } from './window-state-core.ts';

const REVEAL_TIMEOUT_MS = 10_000;
const REVEAL_ASSERT_MS = 1_000;
const CRASH_RELOAD_LIMIT = 1;

export const PRELOAD_PATH = fileURLToPath(new URL('./preload.cjs', import.meta.url));

let cspApplied = false;

// 当前入口文档地址（devUrl ?? prodUrl）——D23 自绘菜单弹窗按它同源派生文档 URL
let currentEntryUrl: string | null = null;

/** 入口文档地址（boot 完成后非 null）；弹窗等同源文档用 new URL(相对名, entry) 派生。 */
export function appEntryUrl(): string | null {
  return currentEntryUrl;
}

/**
 * dev 用 onHeadersReceived 动态注入 CSP（http 下有效；非 meta 标签：
 * dev/prod 分别收紧，且 meta 会与 vite dev 注入的内联脚本互相打架）。
 * 生产的 CSP 由 shellbench:// 协议响应头携带（protocol.ts，决议 D6）。
 */
export function applyContentSecurityPolicy(): void {
  if (cspApplied) return;
  cspApplied = true;

  const devOrigin = process.env.VITE_DEV_SERVER_URL
    ? new URL(process.env.VITE_DEV_SERVER_URL).origin
    : 'http://localhost:5173';

  const directives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${devOrigin}`,
    "object-src 'none'",
    "frame-ancestors 'none'",
  ];
  const headerValue = `${directives.join('; ')};`;

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    // 只给 dev server 自己的响应注入 CSP——web 标签与宿主共用 defaultSession，
    // 第三方站点的响应不能被我们改写（否则外部页面的脚本/请求会被误伤）
    if (!details.url.startsWith(devOrigin)) {
      callback({});
      return;
    }
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [headerValue],
      },
    });
  });
}

export interface MainWindowOptions {
  /** vite dev server 地址（dev 期由 vite-plugin-electron 注入环境变量） */
  devUrl?: string;
  /** 生产入口 URL（shellbench://bundle/index.html，由 protocol.ts 托管） */
  prodUrl: string;
  /** 上次会话的窗口位置尺寸（loadWindowState 的结果） */
  bounds: WindowBounds;
  /** 揭示完成回调（createShell 用它关闭 splash） */
  onRevealed?(): void;
  /** 最大化状态变化（推送 window:maximize-state 给渲染端） */
  onMaximizeChange?(maximized: boolean): void;
  /** 首绘底色（D18：palette × theme 解析注入，唯一来源 shared/palette.ts） */
  backgroundColor: string;
}

function sameDocument(targetUrl: string, entryUrl: string): boolean {
  try {
    const target = new URL(targetUrl);
    const entry = new URL(entryUrl);
    return target.origin === entry.origin && target.pathname === entry.pathname;
  } catch {
    return false;
  }
}

export async function createMainWindow(options: MainWindowOptions): Promise<BrowserWindow> {
  const window = new BrowserWindow({
    width: options.bounds.width,
    height: options.bounds.height,
    ...(options.bounds.x !== undefined && options.bounds.y !== undefined
      ? { x: options.bounds.x, y: options.bounds.y }
      : {}),
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'ShellBench',
    backgroundColor: options.backgroundColor,
    // 任务栏/Alt-Tab 图标（与 assets/icon.png 同源，scripts/generate-icon.mjs 生成）
    icon: join(app.getAppPath(), 'assets', 'icon.png'),
    // 无边框：布局一次定死（决议 D5），窗口按钮由渲染端 WindowControls 承担
    frame: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // 开发者工具全模式可用（D17：用户裁定，dev/生产同形）
      devTools: true,
      // 终端（D12）依赖 rAF 渲染循环：窗口被遮挡时 Chromium 默认暂停 rAF/定时器
      // → xterm DOM 渲染行永不刷新（实测空白、e2e 间歇挂）。桌面工具正确取舍：
      // 关闭后台节流，遮挡/失焦下渲染照常（代价仅后台耗电，可忽略）。
      backgroundThrottling: false,
    },
  });

  if (options.bounds.maximized) window.maximize();

  // 持久化：resize/move 防抖落盘，关闭时立即写（I/O 细节在 window-state.ts）
  const stopTracking = trackWindowState(window);
  window.on('closed', stopTracking);

  window.on('maximize', () => options.onMaximizeChange?.(true));
  window.on('unmaximize', () => options.onMaximizeChange?.(false));

  // 唯一可信入口：在加载前固定，之后所有 IPC 调用都对齐这份基准（authorize.ts）
  const entryUrl = options.devUrl ?? options.prodUrl;
  setTrustedEntryUrl(entryUrl);
  currentEntryUrl = entryUrl;
  // D23：自绘菜单弹窗是同源应用文档，登记其 pathname（dev/prod 同法派生）
  addTrustedPathname(new URL('menu-popup.html', entryUrl).pathname);

  // 揭示三路兜底：ready-to-show / 10s 超时 / load 完成（或失败）——幂等汇聚。
  // 任一路先到先显，另两路 no-op；load 失败也显示窗口（"空白也比看不见强"）。
  let revealed = false;
  const reveal = (): void => {
    if (revealed || window.isDestroyed()) return;
    revealed = true;
    window.show();
    options.onRevealed?.();
    // 自愈：显示后再断言一次（防系统级显示失败把用户卡在无窗口状态）
    setTimeout(() => {
      if (!window.isDestroyed() && !window.isVisible()) window.show();
    }, REVEAL_ASSERT_MS);
  };

  window.once('ready-to-show', reveal);
  const revealTimer = setTimeout(reveal, REVEAL_TIMEOUT_MS);

  const load = options.devUrl ? window.loadURL(options.devUrl) : window.loadURL(options.prodUrl);
  await load
    .then(() => {
      clearTimeout(revealTimer);
      reveal();
    })
    .catch(error => {
      clearTimeout(revealTimer);
      logError('renderer-load', error);
      reveal();
    });

  // 一切窗口内打开请求走 safe-open 白名单，永远不在壳内开新窗口
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url);
    return { action: 'deny' };
  });

  // 导航钉死：跨文档导航一律拦截（同 origin 同 pathname 才算入口文档）。
  // hash/query 变化不触发 will-navigate（由前端 hash 路由处理），天然放行。
  window.webContents.on('will-navigate', (event, url) => {
    if (sameDocument(url, entryUrl)) return;
    event.preventDefault();
    openExternalSafely(url);
  });

  // 渲染进程崩溃：记日志 + 有限次重载（避免卡死在空白页）
  let crashReloads = 0;
  window.webContents.on('render-process-gone', (_event, details) => {
    logError('renderer-crash', `reason=${details.reason} exitCode=${details.exitCode}`);
    if (details.reason !== 'clean-exit' && crashReloads < CRASH_RELOAD_LIMIT) {
      crashReloads += 1;
      setTimeout(() => {
        if (!window.isDestroyed()) window.webContents.reload();
      }, REVEAL_ASSERT_MS);
    }
  });

  logInfo('window', `主窗口就绪 entry=${entryUrl}`);
  return window;
}

/** 窗口域 IPC：无边框窗口的最小化/最大化/关闭/状态查询（WindowControls 消费）。 */
export function registerWindowHandlers(getMainWindow: () => BrowserWindow | null): void {
  defineHandler('window:minimize', () => {
    getMainWindow()?.minimize();
    return { ok: true } as const;
  });

  defineHandler('window:maximize', () => {
    const window = getMainWindow();
    if (!window) return { maximized: false };
    if (window.isMaximized()) window.unmaximize();
    else window.maximize();
    return { maximized: window.isMaximized() };
  });

  defineHandler('window:close', () => {
    getMainWindow()?.close();
    return { ok: true } as const;
  });

  defineHandler('window:is-maximized', () => ({
    maximized: getMainWindow()?.isMaximized() ?? false,
  }));
}

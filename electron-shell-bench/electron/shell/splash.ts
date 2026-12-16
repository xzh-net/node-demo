// 启动 splash：在主窗口揭示前给用户一个即时反馈，防止"点了没反应"。
// 纯内联 data URL（不依赖打包资源，不引 CSP 问题——data 文档自成一体）。
// 幂等：show/close 可重复调用；主窗口 reveal 时由 createShell 关闭。

import { BrowserWindow } from 'electron';

let splashWindow: BrowserWindow | null = null;

const SPLASH_HTML = encodeURIComponent(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>ShellBench</title>
<style>
  html,body{margin:0;height:100%;background:#121211;color:#e7e5e4;
    font:13px/1.4 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;
    -webkit-user-select:none;overflow:hidden}
  .box{display:flex;flex-direction:column;align-items:center;gap:14px}
  .ring{width:34px;height:34px;border-radius:50%;
    border:3px solid #44403c;border-top-color:#f59e0b;animation:spin .8s linear infinite}
  .name{letter-spacing:.14em;font-weight:600}
  @keyframes spin{to{transform:rotate(360deg)}}
</style></head>
<body><div class="box"><div class="ring"></div><div class="name">ShellBench</div></div></body></html>`);

export function showSplash(): void {
  if (splashWindow && !splashWindow.isDestroyed()) return;
  splashWindow = new BrowserWindow({
    width: 320,
    height: 200,
    frame: false,
    resizable: false,
    movable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#121211',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  splashWindow.setMenuBarVisibility(false);
  void splashWindow.loadURL(`data:text/html;charset=utf-8,${SPLASH_HTML}`).then(() => {
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.show();
  });
  splashWindow.on('closed', () => {
    splashWindow = null;
  });
}

export function closeSplash(): void {
  if (!splashWindow || splashWindow.isDestroyed()) return;
  splashWindow.close();
  splashWindow = null;
}

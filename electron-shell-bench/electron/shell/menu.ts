// 应用菜单与右键菜单（P1 商用补齐）：
// - 标准 Edit/View/Window 角色菜单——无边框窗口没有系统菜单栏入口，
//   Alt 键可呼出；右键（渲染层与 web 标签）弹出编辑菜单
// - 刻意不放 Ctrl+T 之类的应用快捷键：菜单加速器会抢走渲染端 keydown，
//   新建标签等本地快捷键由渲染端处理（shared/shortcuts.ts 匹配）
// - Help 入口走 safe-open 白名单

import { Menu, app, BrowserWindow, type WebContents } from 'electron';
import { openExternalSafely } from './safe-open.ts';

const REPOSITORY_URL = 'https://github.com/xzh-net/node-demo';

function editTemplate(): Array<import('electron').MenuItemConstructorOptions> {
  return [
    { role: 'undo', label: '撤销' },
    { role: 'redo', label: '重做' },
    { type: 'separator' },
    { role: 'cut', label: '剪切' },
    { role: 'copy', label: '复制' },
    { role: 'paste', label: '粘贴' },
    { role: 'selectAll', label: '全选' },
  ];
}

export function installAppMenu(): void {
  const menu = Menu.buildFromTemplate([
    {
      label: '文件',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'close', label: '关闭窗口' },
        { type: 'separator' },
        { role: 'quit', label: '退出 ShellBench' },
      ],
    },
    { label: '编辑', submenu: editTemplate() },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'forceReload', label: '强制重新加载' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { role: 'resetZoom', label: '恢复默认缩放' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏切换' },
      ],
    },
    {
      label: '窗口',
      submenu: [{ role: 'minimize', label: '最小化' }, { role: 'zoom', label: '缩放' }],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '项目主页',
          click: () => openExternalSafely(REPOSITORY_URL),
        },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

/** 全局右键菜单接线：所有 webContents（宿主 + web 标签）右键弹编辑菜单。 */
export function installContextMenu(): void {
  app.on('web-contents-created', (_event, contents: WebContents) => {
    contents.on('context-menu', event => {
      event.preventDefault();
      const window = BrowserWindow.fromWebContents(contents);
      if (!window || window.isDestroyed()) return;
      Menu.buildFromTemplate(editTemplate()).popup({ window });
    });
  });
}

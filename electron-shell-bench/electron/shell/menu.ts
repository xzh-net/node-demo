// 应用菜单与右键菜单：
// - 顶级菜单两项：视图/帮助（用户裁定收敛）——标题栏自绘菜单（menu:list/menu:popup）
//   逐项渲染；点击弹出的是该项的二级子菜单本身（menu:popup 直弹 submenu，
//   无"▸"入口行造成的三级观感）
// - 右键编辑菜单（installContextMenu）独立保留：剪切/复制/粘贴等编辑操作的
//   唯一菜单入口（地址栏与内嵌网页依赖它）
// - 刻意不放 Ctrl+T 之类的应用快捷键：菜单加速器会抢走渲染端 keydown，
//   新建标签等本地快捷键由渲染端处理（shared/shortcuts.ts 匹配）；
//   F12 同理由渲染端独占（菜单只保留 toggleDevTools 的默认 Ctrl+Shift+I）

import { Menu, app, BrowserWindow, clipboard, dialog, nativeImage, type WebContents } from 'electron';
import os from 'node:os';
import { join } from 'node:path';
import type { UpdateStatus } from '../../shared/update.ts';
import { defineHandler } from './ipc/define-handler.ts';
import { num } from './ipc/validate.ts';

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

export interface AppMenuOptions {
  /** 帮助菜单导航项（业务配置驱动，壳不写死业务路由；点击经 navigate 发 app:navigate） */
  helpNavigation?: ReadonlyArray<{ label: string; route: string }>;
  /** 帮助菜单导航项的跳转执行：请求渲染端跳到指定 hash 路由（经 app:navigate 事件） */
  navigate?(route: string): void;
  /** 帮助→检查更新：返回更新状态（无 feed 时壳恒返回 disabled） */
  checkUpdate?(): Promise<UpdateStatus>;
  /** 切换开发人员工具：与 F12 同一动态绑定状态机（本项承载 Ctrl+Shift+I 加速器） */
  toggleDevtools?(): void;
}

/** 主题化对话框图标（开发规范：原生对话框必须带 icon）——
 *  Windows 系统默认 info 蓝标与主题（石墨蓝+信号青）冲突；
 *  实测 Electron 的 icon 参数在 Windows 生效（PrintWindow 抓图验证），懒加载缓存。 */
let dialogIcon: ReturnType<typeof nativeImage.createFromPath> | null = null;
function brandIcon(): ReturnType<typeof nativeImage.createFromPath> {
  if (!dialogIcon) {
    dialogIcon = nativeImage.createFromPath(join(app.getAppPath(), 'assets', 'icon.png'));
  }
  return dialogIcon;
}

/** 关于对话框（原生 message box，信息项对齐 VS Code 式清单）：
 *  版本/Electron/Chromium/Node/V8/操作系统。
 *  构建日期与 commit 需要构建期注入（vite define），本期未做。 */
function showAbout(): void {
  const lines = [
    `版本：${app.getVersion()}`,
    `Electron：${process.versions.electron ?? '—'}`,
    `Chromium：${process.versions.chrome ?? '—'}`,
    `Node.js：${process.versions.node ?? '—'}`,
    `V8：${process.versions.v8 ?? '—'}`,
    `操作系统：${os.type()} ${os.arch()} ${os.release()}`,
  ];
  void dialog
    .showMessageBox({
      type: 'info',
      icon: brandIcon(),
      title: '关于 ShellBench',
      message: 'ShellBench',
      detail: lines.join('\n'),
      buttons: ['复制', '确定'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    })
    .then(({ response }) => {
      if (response === 0) clipboard.writeText(`ShellBench\n${lines.join('\n')}`);
    });
}

/** 检查更新：状态 → 原生提示（当前无更新源，恒为"暂无"；配置 feed 后自然升级）。 */
async function showCheckUpdate(checkUpdate: () => Promise<UpdateStatus>): Promise<void> {
  let status: UpdateStatus;
  try {
    status = await checkUpdate();
  } catch (error) {
    status = { state: 'error', message: String(error) };
  }
  const headline =
    status.state === 'disabled'
      ? '暂无可用更新'
      : status.state === 'not-available'
        ? '已是最新版本'
        : status.state === 'available'
          ? `发现新版本 ${status.version}`
          : status.state === 'downloaded'
            ? `新版本 ${status.version} 已下载，重启后安装`
            : status.state === 'error'
              ? `检查更新失败：${status.message}`
              : '正在检查更新…';
  const detail =
    status.state === 'disabled' ? '当前未配置更新源（createShell updateFeed）。' : '';
  await dialog.showMessageBox({
    type: 'info',
    icon: brandIcon(),
    title: '检查更新',
    message: headline,
    ...(detail ? { detail } : {}),
    buttons: ['好'],
    defaultId: 0,
    noLink: true,
  });
}

export function installAppMenu(options: AppMenuOptions = {}): void {
  // 顶级菜单两项（用户裁定收敛）：视图/帮助。
  // menu:popup 弹的是各项的二级子菜单本身（无三级入口行）；
  // 编辑操作只走右键菜单（installContextMenu），F12 归渲染端、Ctrl+Shift+I 随帮助项的 role。
  const menu = Menu.buildFromTemplate([
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'forceReload', label: '强制重新加载' },
        { type: 'separator' },
        { role: 'zoomIn', label: '放大' },
        // 放大快捷键根因（开发规范 §9）：zoomIn 默认 CommandOrControl+Plus（VKEY_OEM_PLUS）
        // 在 Windows 匹配不上用户实际按下的主键盘 Ctrl+=（+ 需 Shift）；小键盘 +/- 是
        // 独立虚拟键（VKEY_ADD/SUBTRACT）默认未挂。补隐藏重复项（visible:false，
        // 不进 menu:popup 与菜单显示），配置存在性由 e2e smoke 断言。
        { role: 'zoomIn', accelerator: 'CommandOrControl+=', visible: false },
        { role: 'zoomIn', accelerator: 'CommandOrControl+numadd', visible: false },
        { role: 'zoomOut', label: '缩小' },
        { role: 'zoomOut', accelerator: 'CommandOrControl+numsub', visible: false },
        { role: 'resetZoom', label: '恢复默认缩放' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏切换' },
      ],
    },
    {
      label: '帮助',
      submenu: [
        // 业务导航项（如"工作台"）来自 ShellConfig.helpNavigation——壳不写死业务路由
        ...(options.helpNavigation ?? []).map(item => ({
          label: item.label,
          click: () => options.navigate?.(item.route),
        })),
        // 开发者工具仅 dev 构建存在（生产不占 Ctrl+Shift+I 加速器，方案甲"生产零占用"）。
        // 不用 role：role 只作用于宿主/焦点 wc，与动态绑定状态机不一致——
        // 自定义项 + 默认加速器 CmdOrCtrl+Shift+I，点击汇入同一 toggle（目标=当前激活页）。
        // F12 由渲染端/视图输入拦截独占（e2e 可测路径），不在此绑定。
        ...(app.isPackaged
          ? []
          : [
              {
                label: '切换开发人员工具',
                accelerator: 'CommandOrCtrl+Shift+I',
                click: () => options.toggleDevtools?.(),
              },
            ]),
        {
          label: '检查更新',
          click: () => {
            if (options.checkUpdate) void showCheckUpdate(options.checkUpdate);
          },
        },
        { type: 'separator' },
        { label: '关于', click: showAbout },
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

/** 标题栏自绘菜单的 IPC（方案①）：
 *  menu:list 把顶层菜单标签交给渲染端渲染——渲染端零硬编码，菜单结构始终与主进程一致；
 *  menu:popup 在指定坐标弹出对应子菜单（原生 Menu.popup，复用同一份应用菜单）。 */
export function registerMenuHandlers(getMainWindow: () => BrowserWindow | null): void {
  defineHandler('menu:list', () => {
    const menu = Menu.getApplicationMenu();
    return {
      items: (menu?.items ?? []).map((item, index) => ({ index, label: item.label })),
    };
  });

  defineHandler('menu:popup', ([request]) => {
    const index = num(request?.index, { min: 0 }, '菜单序号');
    const x = num(request?.x, { min: 0 }, '菜单横坐标');
    const y = num(request?.y, { min: 0 }, '菜单纵坐标');
    const window = getMainWindow();
    const menu = Menu.getApplicationMenu();
    const target = menu?.items[index];
    if (!window || window.isDestroyed() || !menu || !target) {
      return { ok: true } as const; // 窗口/菜单已不存在：静默忽略
    }
    // 弹二级子菜单本身，而不是整个顶级菜单——menu.popup 弹顶级层会先显示
    // "帮助 ▸"入口行再级联出条目，形成三级观感（用户裁定：标题栏 → 条目，两级）。
    const popupTarget = target.submenu ?? menu;
    popupTarget.popup({ window, x: Math.round(x), y: Math.round(y) });
    return { ok: true } as const;
  });
}

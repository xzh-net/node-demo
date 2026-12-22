// 应用菜单与右键菜单：
// - 顶级菜单两项：视图/帮助（用户裁定收敛）——标题栏自绘菜单（menu:list/menu:popup）
//   逐项渲染；点击弹出的是该项的二级子菜单本身（menu:popup 直弹 submenu，
//   无"▸"入口行造成的三级观感）
// - 右键编辑菜单（installContextMenu）独立保留：剪切/复制/粘贴等编辑操作的
//   唯一菜单入口（内嵌网页依赖它）
// - 刻意不放 Ctrl+T 之类的应用快捷键：菜单加速器会抢走渲染端 keydown，
//   新建标签等本地快捷键由渲染端处理（shared/shortcuts.ts 匹配）；
//   F12 同理由渲染端独占（菜单只保留 toggleDevTools 的默认 Ctrl+Shift+I）

import { Menu, app, BrowserWindow, screen, type WebContents } from 'electron';
import { ZOOM_STEP } from '../../shared/settings.ts';
import { popupCoords } from './menu-coords.ts';
import { popupWindowBounds } from './menu-popup-window.ts';
import { defineHandler } from './ipc/define-handler.ts';
import { nonEmptyStr, num, obj } from './ipc/validate.ts';
import { appEntryUrl, PRELOAD_PATH } from './window.ts';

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
  /** 页面跳转执行：请求渲染端跳到指定 hash 路由（经 app:navigate 事件）；
   *  category 可选——打开设置页时指定分类（如「关于」→ 设置-关于） */
  navigate?(route: string, options?: { category?: string }): void;
  /** 切换开发人员工具：与 F12 同一动态绑定状态机（本项承载 Ctrl+Shift+I 加速器） */
  toggleDevtools?(): void;
  /** 界面缩放（D18 单一事实源）：菜单项 → settings store（含夹紧/广播/应用） */
  onZoomDelta?(delta: number): void;
  onZoomReset?(): void;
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
        // 界面缩放（D18）：自定义项走 settings.zoom 单一事实源（role 原生缩放不回写设置会漂移；
        // 用户裁定只缩放界面，网页缩放维持非目标）。加速器三组照旧（开发规范 §9 实测根因）：
        // 主键盘 Ctrl+=（+ 需 Shift 匹配不上）、小键盘 +/- 独立虚拟键未挂——隐藏重复项补挂，
        // 不进 menu:popup 与菜单显示，配置存在性由 e2e smoke 断言。
        { label: '放大', accelerator: 'CommandOrControl+Plus', click: () => options.onZoomDelta?.(ZOOM_STEP) },
        { label: '放大', accelerator: 'CommandOrControl+=', visible: false, click: () => options.onZoomDelta?.(ZOOM_STEP) },
        { label: '放大', accelerator: 'CommandOrControl+numadd', visible: false, click: () => options.onZoomDelta?.(ZOOM_STEP) },
        { label: '缩小', accelerator: 'CommandOrControl+-', click: () => options.onZoomDelta?.(-ZOOM_STEP) },
        { label: '缩小', accelerator: 'CommandOrControl+numsub', visible: false, click: () => options.onZoomDelta?.(-ZOOM_STEP) },
        { label: '恢复默认缩放', accelerator: 'CommandOrControl+0', click: () => options.onZoomReset?.() },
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
        // 开发者工具（D17：用户裁定全模式可用，dev/生产同形）。
        // 不用 role：role 只作用于宿主/焦点 wc，与动态绑定状态机不一致——
        // 自定义项 + 默认加速器 CmdOrCtrl+Shift+I，点击汇入同一 toggle（目标=当前激活页）。
        // F12 由渲染端/视图输入拦截独占（e2e 可测路径），不在此绑定。
        {
          label: '切换开发人员工具',
          accelerator: 'CommandOrCtrl+Shift+I',
          click: () => options.toggleDevtools?.(),
        },
        { type: 'separator' },
        // 关于 = 打开设置页「关于」分类（D9：原生关于/检查更新对话框移除，
        // 版本与运行时信息改在设置-关于展示；检查更新入口后续随更新通道回归）
        { label: '关于', click: () => options.navigate?.('#/settings', { category: 'about' }) },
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
    // 终审 Important#2：渲染端坐标是缩放后的 CSS px，原生 popup 收窗口 DIP → 乘 zoomFactor
    const coords = popupCoords(x, y, window.webContents.getZoomFactor());
    popupTarget.popup({ window, x: coords.x, y: coords.y });
    return { ok: true } as const;
  });

  // D23（自绘菜单弹窗，取代 D20 原生弹出；"没有置灰"根治）：
  // 原生菜单禁用态 = 系统灰度、无样式 API（实测画不出参考图的浅灰），且菜单项
  // 无法被 e2e 点击（平台盲区）→ 独立透明子窗口 + 自绘卡片：置灰样式完全可控、
  // 菜单项 e2e 可真实点击；子窗口浮于网页之上，天然无 D20"渲染端下拉遮挡跳走"问题。
  // 结算：点选 → menu:choose(id)；Esc/失焦/外部点击 → 关窗即取消（幂等，单例防误杀）。
  let pendingChoose: ((id: string | null) => void) | null = null;
  let popupWindow: BrowserWindow | null = null;
  const settleChoose = (id: string | null): void => {
    const resolve = pendingChoose;
    pendingChoose = null;
    resolve?.(id);
  };

  defineHandler('menu:popup-items', async ([request]) => {
    const payload = obj(request ?? {}, '弹出参数');
    const items = payload.items;
    if (!Array.isArray(items) || items.length === 0) throw new Error('菜单条目为空');
    if (items.some(item => item === null || typeof item !== 'object')) {
      throw new Error('菜单条目格式无效');
    }
    const main = getMainWindow();
    const entry = appEntryUrl();
    if (!main || main.isDestroyed() || !entry) return { chosen: null } as const;

    // 单例：先结算并销毁旧弹窗（旧窗 closed 回调只认"当前窗口"，不会误杀新 pending）
    settleChoose(null);
    if (popupWindow && !popupWindow.isDestroyed()) popupWindow.destroy();
    popupWindow = null;

    // 锚点：渲染端传按钮右下角（CSS px → 屏幕 DIP = 窗口原点 + ×zoomFactor，D12 同源换算）；
    // 缺省锚到系统光标
    const at = payload.at as { x: unknown; y: unknown } | undefined;
    let anchor: { x: number; y: number };
    if (
      at &&
      typeof at.x === 'number' &&
      typeof at.y === 'number' &&
      Number.isFinite(at.x) &&
      Number.isFinite(at.y)
    ) {
      const winBounds = main.getBounds();
      const zoom = main.webContents.getZoomFactor();
      anchor = { x: winBounds.x + at.x * zoom, y: winBounds.y + at.y * zoom };
    } else {
      anchor = screen.getCursorScreenPoint();
    }
    const rows = items.length;
    const separators = items.filter(
      item => (item as { separator?: boolean }).separator === true,
    ).length;
    const rect = popupWindowBounds(
      anchor,
      rows,
      separators,
      screen.getDisplayNearestPoint(anchor).workArea,
    );

    const popup = new BrowserWindow({
      ...rect,
      show: false,
      frame: false,
      resizable: false,
      movable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: true,
      transparent: true,
      hasShadow: false,
      webPreferences: {
        preload: PRELOAD_PATH,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        devTools: true,
      },
    });
    popup.setMenuBarVisibility(false);
    popupWindow = popup;

    // 主窗口重获焦点 = 用户点到外部 → 关闭（popup 自身 blur 双保险，覆盖从未聚焦的情形）
    const closeOnMainFocus = (): void => {
      if (!popup.isDestroyed()) popup.close();
    };
    main.on('focus', closeOnMainFocus);

    const chosen = await new Promise<string | null>(resolve => {
      pendingChoose = resolve;
      popup.once('closed', () => {
        if (popupWindow === popup) {
          popupWindow = null;
          settleChoose(null); // 未经选择就关闭 → 取消
        }
      });
      popup.on('blur', () => {
        if (!popup.isDestroyed()) popup.close();
      });
      const doc = `${new URL('menu-popup.html', entry).href}#${encodeURIComponent(JSON.stringify(items))}`;
      void popup
        .loadURL(doc)
        .then(() => {
          if (!popup.isDestroyed()) {
            popup.show();
            popup.focus();
          }
        })
        .catch(() => settleChoose(null));
    });

    main.removeListener('focus', closeOnMainFocus);
    if (popupWindow === popup) {
      if (!popup.isDestroyed()) popup.destroy();
      popupWindow = null;
    }
    return { chosen };
  });

  // D23：弹窗内结算（点选 = id；Esc/取消 = null）；无待选弹窗 → ok:false（幂等防脏选择）
  defineHandler('menu:choose', ([choice]) => {
    const payload = obj(choice ?? {}, '选择参数');
    const raw = payload.id;
    const id = raw === null || raw === undefined ? null : nonEmptyStr(raw, '条目 id');
    if (!pendingChoose) return { ok: false } as const;
    settleChoose(id);
    return { ok: true } as const;
  });
}

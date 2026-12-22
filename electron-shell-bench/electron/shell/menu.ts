// 应用菜单与右键菜单：
// - 顶级菜单两项：视图/帮助（用户裁定收敛）——标题栏自绘菜单（menu:list/menu:popup）
//   逐项渲染；点击弹出的是该项的二级子菜单本身（menu:popup 直弹 submenu，
//   无"▸"入口行造成的三级观感）
// - 右键编辑菜单（installContextMenu）独立保留：剪切/复制/粘贴等编辑操作的
//   唯一菜单入口（内嵌网页依赖它）
// - 刻意不放 Ctrl+T 之类的应用快捷键：菜单加速器会抢走渲染端 keydown，
//   新建标签等本地快捷键由渲染端处理（shared/shortcuts.ts 匹配）；
//   F12 同理由渲染端独占（菜单只保留 toggleDevTools 的默认 Ctrl+Shift+I）

import { Menu, app, BrowserWindow, type WebContents } from 'electron';
import { ZOOM_STEP } from '../../shared/settings.ts';
import { popupCoords } from './menu-coords.ts';
import { buildPopupTemplate, createSettler, type PopupItemSpec } from './menu-popup-items.ts';
import { defineHandler } from './ipc/define-handler.ts';
import { num, obj } from './ipc/validate.ts';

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

  // D20（历史下拉 / ... 六项的原生弹出，"页面跳走"修复②的载体）：
  // 渲染端构造条目（navbar-menu.ts 单测锁定内容）→ 这里动态建模板、弹原生菜单、
  // 等选择——返回选中 id 或 null（取消）。与 menu:popup 的区别：模板由请求条目
  // 动态生成，不复用应用菜单结构。
  // 结算顺序：Electron 点击条目时先派发 item.click 再关菜单（did-close 在后），
  // createSettler 幂等——即便顺序假设失效也只会得到 null（取消），不会崩溃。
  defineHandler('menu:popup-items', async ([request]) => {
    const payload = obj(request ?? {}, '弹出参数');
    const items = payload.items;
    if (!Array.isArray(items) || items.length === 0) throw new Error('菜单条目为空');
    if (items.some(item => item === null || typeof item !== 'object')) {
      throw new Error('菜单条目格式无效');
    }
    const window = getMainWindow();
    if (!window || window.isDestroyed()) return { chosen: null } as const;
    const settler = createSettler<string | null>();
    const menu = Menu.buildFromTemplate(
      buildPopupTemplate(items as PopupItemSpec[], id => settler.settle(id)),
    );
    // 取消（Esc/点外）→ null。用 will-close + 50ms 宽限：item.click 与菜单关闭的
    // 派发顺序无官方保证——宽限期内 click 先到则幂等胜出，超时才落 null（取消感知无感）。
    menu.once('menu-will-close', () => {
      setTimeout(() => settler.settle(null), 50);
    });
    menu.popup({ window });
    return { chosen: await settler.promise };
  });
}

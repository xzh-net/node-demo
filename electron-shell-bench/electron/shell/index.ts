// 壳的唯一入口：createShell(config)。
// 时序（必须严格）：
//   1. ready 之前：userData 重定向（e2e 隔离）→ 日志初始化 → CDP 端口开关（D3，默认关）
//      → 特权 scheme 登记（D6）→ IPC 通道注册（壳内置 + 业务 handlers）
//   2. ready 之后：CSP 注入（dev）→ 设置加载 → 菜单 → splash → 建窗（固定可信入口）
//      → 标签宿主接线 → 托盘同步 → 更新器接线 → 激活能力
// 业务侧只需要在 electron/index.ts 里调用本函数并传入 config（设计 §5.2）。

import { app, BrowserWindow, dialog } from 'electron';
import { join } from 'node:path';
import type { InvokeChannel } from '../../shared/ipc-channels.ts';
import type { ChannelHandler } from '../../shared/ipc.ts';
import type { SettingsPayload } from '../../shared/ipc-map.ts';
import { SHELL_SECTIONS, type AppSettings } from '../../shared/settings.ts';
import type { UpdateStatus } from '../../shared/update.ts';
import { toScrubbedMessage } from '../../shared/to-message.ts';
import { activateCapabilities, registerCapability } from './capability.ts';
import { defineHandler, type IpcHandler } from './ipc/define-handler.ts';
import { initLogging, logError, logInfo } from './logging.ts';
import { installAppMenu, installContextMenu, registerMenuHandlers } from './menu.ts';
import { attachBundleProtocol, bundleEntryUrl, registerBundleScheme } from './protocol.ts';
import { registerSettingsHandlers, SettingsStore } from './settings.ts';
import { closeSplash, showSplash } from './splash.ts';
import { registerSurfaceHandlers } from './surface/handlers.ts';
import { TabHost } from './surface/tab-host.ts';
import { TabRegistry } from './surface/tab-registry.ts';
import { isTrayActive, syncTrayToSettings, type TrayHost } from './tray.ts';
import { Updater, registerUpdateHandlers } from './updater.ts';
import { applyContentSecurityPolicy, createMainWindow, registerWindowHandlers } from './window.ts';
import { loadWindowState } from './window-state.ts';

export interface ShellConfig {
  /** 渲染端源入口（相对项目根，如 src/index.html）。dev 用 vite 服务地址；
   *  prod 映射为 dist/ 下同名文件，由 shellbench:// 协议托管（决议 D6）。 */
  entry: string;
  /** 业务 IPC handler（通道必须先在 shared/ipc-channels.ts + ipc-map.ts 登记）。 */
  handlers?: { [C in InvokeChannel]?: ChannelHandler<C> };
  /** 业务设置分区（设置页导航会追加这些分区；控件由业务在渲染端实现）。 */
  settingsSections?: Array<{ id: string; label: string }>;
  /** 能力接缝登记（设计 §4.6，本期恒空数组）。 */
  capabilities?: Array<{ id: string; setup: () => void }>;
  /** 更新源；未配置时更新器恒为 disabled、不发任何网络请求（决议 D4）。 */
  updateFeed?: string;
}

export interface ShellHandle {
  showMainWindow(): void;
  getSettings(): AppSettings;
}

export function createShell(config: ShellConfig): ShellHandle {
  // ── ready 之前必须完成 ──
  // （main.ts 已在取单实例锁前做过同样的覆盖；此处幂等兜底，
  // 保证直接使用 createShell 的宿主也不会漏掉隔离目录）
  const userDataOverride = process.env.SHELLBENCH_USER_DATA_DIR;
  if (userDataOverride) app.setPath('userData', userDataOverride);

  initLogging();

  // 决议 D3：外部 CDP 驱动接缝。进程级开关必须在 ready 前注入，默认不设 = 零暴露。
  const cdpPort = process.env.SHELLBENCH_CDP_PORT;
  if (cdpPort && /^\d{2,5}$/.test(cdpPort)) {
    app.commandLine.appendSwitch('remote-debugging-port', cdpPort);
  }

  app.setName('ShellBench');
  app.setAppUserModelId('com.shellbench.app');

  // 特权 scheme 必须在 ready 之前登记（Electron 时序要求）
  registerBundleScheme();

  const store = new SettingsStore();
  let mainWindow: BrowserWindow | null = null;
  let tabHost: TabHost | null = null;
  let quitting = false;

  const showMainWindow = (): void => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  };

  const sendEvent = (channel: string, payload: unknown): void => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, payload);
    }
  };

  const trayHost: TrayHost = {
    showMainWindow,
    quit: () => app.quit(),
  };

  const settingsPayload = (): SettingsPayload => ({
    settings: store.get(),
    sections: [...SHELL_SECTIONS, ...(config.settingsSections ?? [])],
  });

  const broadcastSettings = (): void => {
    const payload = settingsPayload();
    sendEvent('settings:changed', payload);
    syncTrayToSettings(payload.settings, trayHost);
  };

  // ── 标签注册表（主进程权威状态）──
  const tabRegistry = new TabRegistry({
    publish: snapshot => sendEvent('tabs:state', snapshot),
    maxTabs: () => store.get().browser.maxTabs,
  });
  tabRegistry.seedFeatures([
    { id: 'home', route: '#/', title: '首页' },
    { id: 'about', route: '#/about', title: '关于' },
    { id: 'settings', route: '#/settings', title: '设置' },
  ]);

  // ── 壳内置通道 ──
  registerWindowHandlers(() => mainWindow);
  registerMenuHandlers(() => mainWindow);

  defineHandler('app:info', () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node,
    packaged: app.isPackaged,
  }));

  defineHandler('app:ping', ([sentAt]) => ({ echo: sentAt, serverTime: Date.now() }));

  // dev 专属：F12（渲染端 keydown → 此通道）。生产双重把关：
  // 渲染端按 app:info.packaged 不挂监听 + 这里 isPackaged 直接拒绝（深度防御）。
  defineHandler('app:toggle-devtools', () => {
    const window = mainWindow;
    if (app.isPackaged || !window || window.isDestroyed()) return { open: false };
    if (window.webContents.isDevToolsOpened()) {
      window.webContents.closeDevTools();
      return { open: false };
    }
    window.webContents.openDevTools();
    return { open: true };
  });

  registerSettingsHandlers(store, broadcastSettings, config.settingsSections ?? []);

  registerSurfaceHandlers({
    registry: tabRegistry,
    getHost: () => tabHost,
    getSettings: () => store.get(),
  });

  const updater = new Updater({
    feed: config.updateFeed,
    autoCheck: store.get().update.autoCheck,
    onChange: (status: UpdateStatus) => sendEvent('update:status-changed', status),
  });
  registerUpdateHandlers(updater);

  // ── 业务通道（重复通道会在这里抛错，启动即暴露）──
  const businessEntries = Object.entries(config.handlers ?? {}) as Array<
    [InvokeChannel, IpcHandler<InvokeChannel>]
  >;
  for (const [channel, handler] of businessEntries) {
    defineHandler(channel, handler);
  }

  // ── 能力接缝登记（本期 registry 为空）──
  for (const capability of config.capabilities ?? []) {
    registerCapability(capability.id, capability.setup);
  }

  // ── ready 之后 ──
  const start = async (): Promise<void> => {
    const appPath = app.getAppPath();
    const distRoot = join(appPath, 'dist');
    // 源入口 src/xxx 映射为构建产物 dist/xxx（构建约定见 vite.config.ts）
    const entryPath = config.entry.startsWith('src/')
      ? `/${config.entry.slice('src/'.length)}`
      : `/${config.entry}`;
    attachBundleProtocol(distRoot, entryPath); // 生产入口：shellbench:// 托管构建产物（带 CSP 响应头）

    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl) applyContentSecurityPolicy(); // dev 走 http，CSP 由 onHeadersReceived 注入

    await store.load();
    const bounds = await loadWindowState();

    installAppMenu();
    installContextMenu();

    showSplash();
    mainWindow = await createMainWindow({
      devUrl,
      prodUrl: bundleEntryUrl(entryPath),
      bounds,
      onRevealed: closeSplash,
      onMaximizeChange: maximized => sendEvent('window:maximize-state', maximized),
    });

    // 标签宿主：WebContentsView 托管（决议 D1），chrome 高度与渲染端三行布局一致
    const host = new TabHost({ window: mainWindow, chromeHeight: 108, registry: tabRegistry });
    tabHost = host;
    mainWindow.on('resize', () => host.relayout());
    host.sync(tabRegistry.snapshot());

    mainWindow.on('close', event => {
      if (!quitting && isTrayActive() && store.get().window.closeBehavior === 'tray') {
        event.preventDefault(); // 关闭到托盘（tray 模式才激活，见 syncTrayToSettings）
        mainWindow?.hide();
      }
    });
    mainWindow.on('closed', () => {
      host.destroyAll();
      tabHost = null;
      mainWindow = null;
    });

    syncTrayToSettings(store.get(), trayHost);
    updater.start();
    activateCapabilities();
    logInfo('shell', `就绪 v${app.getVersion()} (${app.isPackaged ? 'packaged' : 'dev'})`);
  };

  void app
    .whenReady()
    .then(start)
    .catch(error => {
      logError('shell-start', error);
      dialog.showErrorBox('ShellBench 启动失败', toScrubbedMessage(error));
      app.quit();
    });

  app.on('before-quit', () => {
    quitting = true; // 放行 close 拦截（托盘模式下退出按钮要能真正退出）
  });
  app.on('window-all-closed', () => {
    app.quit(); // Windows-first 壳：窗口全关即退出（托盘常驻由 closeBehavior 控制）
  });

  return {
    showMainWindow,
    getSettings: () => store.get(),
  };
}

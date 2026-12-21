// 壳的唯一入口：createShell(config)。
// 时序（必须严格）：
//   1. ready 之前：userData 重定向（e2e 隔离）→ 日志初始化 → CDP 端口开关（D3，默认关）
//      → 特权 scheme 登记（D6）→ IPC 通道注册（壳内置 + 业务 handlers）
//   2. ready 之后：CSP 注入（dev）→ 设置加载 → 菜单 → splash → 建窗（固定可信入口）
//      → 标签宿主接线 → 托盘同步 → 更新器接线 → 激活能力
// 业务侧只需要在 electron/index.ts 里调用本函数并传入 config（设计 §5.2）。

import { app, BrowserWindow, dialog, nativeTheme, shell } from 'electron';
import { join } from 'node:path';
import os from 'node:os';
import type { InvokeChannel } from '../../shared/ipc-channels.ts';
import type { ChannelHandler } from '../../shared/ipc.ts';
import type { SettingsPayload } from '../../shared/ipc-map.ts';
import { CHROME_HEIGHT, DEFAULT_SETTINGS, RAIL_WIDTH, SHELL_SECTIONS, type AppSettings } from '../../shared/settings.ts';
import { SURFACES } from '../../shared/palette.ts';
import type { TabsSnapshot } from '../../shared/tab.ts';
import type { UpdateStatus } from '../../shared/update.ts';
import { toScrubbedMessage } from '../../shared/to-message.ts';
import { activateCapabilities, registerCapability } from './capability.ts';
import { coalesce } from './coalesce.ts';
import { DevtoolsController } from './devtools.ts';
import { defineHandler, type IpcHandler } from './ipc/define-handler.ts';
import { createSender } from './ipc/send-event.ts';
import { initLogging, logError, logInfo, logWarn } from './logging.ts';
import { installAppMenu, installContextMenu, registerMenuHandlers } from './menu.ts';
import { attachBundleProtocol, bundleEntryUrl, registerBundleScheme } from './protocol.ts';
import { registerSettingsHandlers, SettingsStore } from './settings.ts';
import { closeSplash, showSplash } from './splash.ts';
import { registerSurfaceHandlers } from './surface/handlers.ts';
import { TabHost } from './surface/tab-host.ts';
import { TerminalManager } from './terminal.ts';
import { resolveSeedTabs, TabRegistry, type FeatureSeed } from './surface/tab-registry.ts';
import { isTrayActive, syncTrayToSettings, type TrayHost } from './tray.ts';
import { Updater, registerUpdateHandlers } from './updater.ts';
import { applyContentSecurityPolicy, createMainWindow, registerWindowHandlers } from './window.ts';
import { loadWindowState } from './window-state.ts';
import { clearSession, loadSession, saveSessionSync } from './session-state.ts';
import { HistoryStore } from './history.ts';

export type { FeatureSeed } from './surface/tab-registry.ts';

export interface ShellConfig {
  /** 渲染端源入口（相对项目根，如 src/index.html）。dev 用 vite 服务地址；
   *  prod 映射为 dist/ 下同名文件，由 shellbench:// 协议托管（决议 D6）。 */
  entry: string;
  /** 业务 IPC handler（通道必须先在 shared/ipc-channels.ts + ipc-map.ts 登记）。 */
  handlers?: { [C in InvokeChannel]?: ChannelHandler<C> };
  /** 业务 feature 页面标签（渲染端组件须在 src/pages/index.ts 的注册表配对注册；
   *  壳自带的设置页恒在最后，无需登记）。 */
  featureTabs?: readonly FeatureSeed[];
  /** 帮助菜单导航项（如 { label: '工作台', route: '#/' }）；不配置则帮助菜单无导航项。 */
  helpNavigation?: ReadonlyArray<{ label: string; route: string }>;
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

  const sendEvent = createSender(() => mainWindow);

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

  // ── 浏览历史（D20）：内存态 + history.json；关窗/退出同步冲刷（与会话同教训）──
  const historyStore = new HistoryStore(app.getPath('userData'));

  // ── 会话持久化（D18/评审 Q5-Q8）：注册表变更 → 500ms 合并写；仅 restoreTabs=true 写 ──
  let sessionTimer: NodeJS.Timeout | null = null;  // 会话落盘闸门（终审 Important#1）：首次用户动作或"开启恢复"后才放行——
  // 否则启动恢复期的自动导航补丁/关窗冲刷会把 maxTabs 截断后的会话回写覆盖原文件
  let sessionSaveArmed = false;
  const persistSessionNow = (): void => {
    if (sessionTimer) {
      clearTimeout(sessionTimer);
      sessionTimer = null;
    }
    if (!store.get().browser.restoreTabs) return;
    if (!sessionSaveArmed) return; // 无用户动作：保留原会话文件（截断不落盘）
    const snap = tabRegistry.snapshot();
    const urls = snap.tabs
      .filter(tab => tab.kind === 'web' && tab.url !== undefined)
      .map(tab => tab.url as string);
    const active = snap.tabs.find(tab => tab.id === snap.activeId);
    // 评审 Q8：仅退出时激活的是 web 才持久化 activeUrl
    const activeUrl = active?.kind === 'web' && active.url !== undefined ? active.url : undefined;
    try {
      // 同步落盘（评审 Q6a）：退出时序不等异步回调，rename 必须当场完成
      saveSessionSync(
        app.getPath('userData'),
        activeUrl !== undefined ? { urls, activeUrl } : { urls },
      );
    } catch (error) {
      logWarn('session', String(error));
    }
  };
  const scheduleSessionSave = (): void => {
    if (!sessionSaveArmed) return; // 终审 Important#1：启动恢复期自动变更不回写
    if (!store.get().browser.restoreTabs) return;
    if (sessionTimer) clearTimeout(sessionTimer);
    sessionTimer = setTimeout(persistSessionNow, 500);
  };
  app.on('before-quit', () => {
    persistSessionNow(); // 评审 Q6a：退出路径统一冲刷（与 close 双保险，幂等）
    historyStore.flushSync(); // D20：历史同冲刷
  });

  // ── 标签注册表（主进程权威状态）──
  // 推送经 coalesce 合并到微任务：导航/标题连发只推最后一份完整快照（设计 §5.6
  // "高频推送走 coalesce" 的落地——快照 last-wins，渲染端 revision 丢弃旧包）
  const tabRegistry = new TabRegistry({
    publish: coalesce((snapshot: TabsSnapshot) => sendEvent('tabs:state', snapshot)),
    maxTabs: () => store.get().browser.maxTabs,
    onChanged: scheduleSessionSave, // D18：每次变更进防抖落盘
  });
  tabRegistry.seedFeatures(resolveSeedTabs(config.featureTabs));

  // ── 调试工具动态绑定（两通道 · 层1）：目标=当前激活页，随标签切换接力 ──
  // 布局记忆交 Electron last-used（打开不传 mode，见 devtools.ts 头注释）
  const devtools = new DevtoolsController({
    getActive: () => {
      const active = tabRegistry.active();
      if (active?.kind === 'web' && tabHost) {
        const view = tabHost.getActiveView(active.id);
        if (view && !view.webContents.isDestroyed()) {
          return { target: view.webContents, kind: 'web' as const };
        }
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        return { target: mainWindow.webContents, kind: 'host' as const };
      }
      return null;
    },
    debug: message => logInfo('devtools', message),
  });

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
    // 原生关于对话框（D9 移除）的字段归宿：设置-关于页逐行展示
    v8: process.versions.v8 ?? '',
    os: `${os.type()} ${os.arch()} ${os.release()}`,
    packaged: app.isPackaged,
  }));

  // D18 数据文件夹：打开 userData 目录（openPath 成功返回空串）
  defineHandler('app:open-user-data', async () => {
    const error = await shell.openPath(app.getPath('userData'));
    return error ? { ok: false as const, error } : { ok: true as const };
  });

  // D20 浏览历史：最近列表（新标签面板 / 地址栏历史按钮 / ... 菜单共用）
  defineHandler('history:list', ([limit]) => ({
    entries: historyStore.list(
      typeof limit === 'number' ? Math.min(Math.max(Math.trunc(limit), 1), 100) : 20,
    ),
  }));

  // D20（用户截图项）：清除历史 → 清空+删文件 + 广播（空白面板实时刷新）
  defineHandler('history:clear', () => {
    historyStore.clear();
    sendEvent('history:changed', { ok: true });
    return { ok: true } as const;
  });

  // F12（渲染端 keydown → 此通道）/ 菜单 Ctrl+Shift+I → 同一状态机（D17：全模式可用）。
  // 动态绑定：目标 = 当前激活页（web 标签 → 该视图；否则宿主）；
  // 布局记忆：打开不传 mode → Electron last-used 恢复用户 Dock side 选择（devtools.ts 头注释有证据链）。
  defineHandler('app:toggle-devtools', () => devtools.toggle());

  defineHandler('app:devtools-state', () => devtools.getState());

  // D18 界面缩放单一事实源：settings.zoom → 宿主 zoomFactor + 视图 bounds 重排（评审 Q2）
  const applyZoom = (settings: AppSettings): void => {
    mainWindow?.webContents.setZoomFactor(settings.appearance.zoom / 100);
    tabHost?.relayout();
  };
  // D18 色板底色（评审 Q4）：palette × theme → 窗口/视图底色，唯一来源 shared/palette.ts
  const resolvedBg = (): string => {
    const current = store.get();
    const dark =
      current.appearance.theme === 'dark' ||
      (current.appearance.theme === 'system' && nativeTheme.shouldUseDarkColors);
    const surfaces = SURFACES[current.appearance.palette];
    return dark ? surfaces.graphite900 : surfaces.mist;
  };
  // 评审 Q6：restoreTabs (b) 开启即存一次 (c) 关闭即清；比较基线在 store.load 后校准
  let lastRestoreTabs = false;
  const onSettingsApplied = (settings: AppSettings): void => {
    applyZoom(settings);
    // 终审 Important#5：主题/调色板切换 → 窗口与已建视图底色同步（创建期底色不够）
    mainWindow?.setBackgroundColor(resolvedBg());
    tabHost?.refreshBackground();
    if (settings.browser.restoreTabs !== lastRestoreTabs) {
      lastRestoreTabs = settings.browser.restoreTabs;
      if (lastRestoreTabs) {
        sessionSaveArmed = true; // 开启恢复 = 用户动作，放行落盘（Q6b）
        persistSessionNow();
      } else {
        void clearSession(app.getPath('userData')).catch(error =>
          logWarn('session', String(error)),
        );
      }
    }
  };
  const settingsApi = registerSettingsHandlers(
    store,
    broadcastSettings,
    config.settingsSections ?? [],
    onSettingsApplied,
  );

  // 终端进程托管（D12）：输出广播回渲染端，退出标记注册表标题；
  // 关窗必须 killAll（Windows 子进程不随父进程自动退出）
  const terminalManager = new TerminalManager({
    sendData: (tabId, data) => sendEvent('term:data', { tabId, data }),
    shell: () => store.get().terminal.shell, // D18：设置驱动（''=自动，见 resolveShellArgv）
    onExit: tabId => {
      const tab = tabRegistry.get(tabId);
      if (tab && !tab.title.includes('已退出')) {
        tabRegistry.update(tabId, { title: `${tab.title}（已退出）` });
      }
    },
  });

  registerSurfaceHandlers({
    registry: tabRegistry,
    getHost: () => tabHost,
    getSettings: () => store.get(),
    terminal: terminalManager,
    // 激活页变化（切换/新建/关闭回落）→ 调试工具跟随接力
    onActivated: () => devtools.follow(),
    // 终审 Important#1：用户动作放行会话落盘（启动期自动变更一律不回写）
    onUserMutation: () => {
      sessionSaveArmed = true;
    },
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
    await historyStore.load(); // D20：浏览历史读盘（缺损 → 空）
    lastRestoreTabs = store.get().browser.restoreTabs; // Q6：校准首笔 commit 的比较基线

    // D18 会话恢复（评审 Q5/Q8）：仅 web URL；activeUrl 匹配才改激活（否则保持种子默认）。
    // 落盘闸门 sessionSaveArmed 在启动期恒 false → 恢复/导航补丁一律不回写（终审 Important#1）
    if (store.get().browser.restoreTabs) {
      const session = await loadSession(app.getPath('userData'));
      for (const url of session.urls) {
        try {
          tabRegistry.create(url); // maxTabs 超限抛错 → 停止恢复
        } catch {
          break;
        }
      }
      if (session.activeUrl) {
        const webTabs = tabRegistry.snapshot().tabs.filter(tab => tab.kind === 'web');
        const target =
          webTabs.find(tab => tab.url === session.activeUrl) ??
          webTabs[0]; // 终审 Important#1：activeUrl 被 maxTabs 截断 → 回退首个恢复 web
        if (target) tabRegistry.activate(target.id);
      }
    }
    const bounds = await loadWindowState();

    installAppMenu({
      // 帮助菜单导航项由业务配置（ShellConfig.helpNavigation），壳不写死业务路由；
      // 点击经 app:navigate 事件让渲染端跳转（置 hash + 激活 feature 标签）；
      // 关于项走 category 定位到设置页「关于」分类（D9）
      navigate: (route, navigateOptions) =>
        sendEvent('app:navigate', { route, ...navigateOptions }),
      helpNavigation: config.helpNavigation,
      // 帮助/视图→切换开发人员工具：与 F12 同一状态机（Ctrl+Shift+I 加速器在此项上）
      toggleDevtools: () => devtools.toggle(),
      // 界面缩放（D18）：菜单与设置同一 store——commit 内含 sanitize 夹紧 + 广播 + 应用
      onZoomDelta: delta =>
        settingsApi.commit({ appearance: { zoom: store.get().appearance.zoom + delta } }),
      onZoomReset: () =>
        settingsApi.commit({ appearance: { zoom: DEFAULT_SETTINGS.appearance.zoom } }),
    });
    installContextMenu();

    showSplash();
    mainWindow = await createMainWindow({
      devUrl,
      prodUrl: bundleEntryUrl(entryPath),
      bounds,
      // 首绘底色（D18 色板唯一来源：palette × theme 解析，与视图底色同源）
      backgroundColor: resolvedBg(),
      onRevealed: closeSplash,
      onMaximizeChange: maximized => sendEvent('window:maximize-state', maximized),
    });

    // 标签宿主：WebContentsView 托管（决议 D1），chrome 高度/竖栏宽度与渲染端布局一致
    const host = new TabHost({
      window: mainWindow,
      chromeHeight: CHROME_HEIGHT,
      railWidth: RAIL_WIDTH,
      registry: tabRegistry,
      // web 视图内的 F12（外部页面无渲染层代码，主进程 before-input 拦截 → 同一状态机）
      toggleDevtools: () => devtools.toggle(),
      // 视图实底色（D18 色板唯一来源：palette × theme 解析）——消除切换首帧闪烁
      backgroundColor: resolvedBg,
      // 界面缩放（D18）：bounds 让位量随 zoomFactor 缩放（评审 Q2，与宿主渲染层同源）
      zoom: () => store.get().appearance.zoom / 100,
      // 浏览历史（D20）：导航记录 + 标题补写
      onHistory: url => historyStore.record(url),
      onHistoryTitle: (url, title) => historyStore.updateTitle(url, title),
    });
    tabHost = host;
    // 评审 Q5：恢复的激活 web 标签急切建视图（否则 sync/show 无视图早退 → 白屏）
    const activeRestored = tabRegistry.active();
    if (activeRestored?.kind === 'web') host.ensureView(activeRestored);
    applyZoom(store.get()); // 初始缩放应用（store.load 已在 createMainWindow 之前完成）
    // 竞态兜底：渲染端 settings:update 可能早于 mainWindow/tabHost 赋值（loadURL 期间
    // 脚本已执行），onSettingsApplied 的可选链会静默跳过且无重试——就绪后按当前设置补全
    // （底色/视图底色/缩放同源；e2e 窗口底色用例间歇失败的根因）
    mainWindow.setBackgroundColor(resolvedBg());
    tabHost.refreshBackground();
    mainWindow.on('resize', () => host.relayout());
    host.sync(tabRegistry.snapshot());

    mainWindow.on('close', event => {
      // 评审 Q6a：关窗即冲刷会话（与 window-state 同款时机；防抖尾巴不丢）
      persistSessionNow();
      historyStore.flushSync(); // D20：历史同冲刷
      if (!quitting && isTrayActive() && store.get().window.closeBehavior === 'tray') {
        event.preventDefault(); // 关闭到托盘（tray 模式才激活，见 syncTrayToSettings）
        mainWindow?.hide();
      }
    });
    mainWindow.on('closed', () => {
      host.destroyAll();
      terminalManager.killAll(); // D12：防孤儿 shell 进程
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

// 每个 IPC 通道的请求/响应契约。
// 与 ipc-channels.ts 一一对应；缺失或多余都会触发 shared/ipc.ts 的编译期断言。

import type { AppSettings, SettingsPatch } from './settings.ts';
import type { TabRecord, TabsSnapshot } from './tab.ts';
import type { HistoryEntry } from './history.ts';
import type { UpdateStatus } from './update.ts';

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  electron: string;
  chrome: string;
  node: string;
  /** V8 引擎版本（原生关于对话框字段的归宿，D9 后在设置-关于展示） */
  v8: string;
  /** 操作系统详情：`${os.type()} ${os.arch()} ${os.release()}`（如 Windows_NT x64 10.0.x） */
  os: string;
  /** 打包态判定（展示/诊断用；开发者工具不再按此分流——D17 全模式可用） */
  packaged: boolean;
}

/** 调试工具状态（两通道之层1：动态绑定）——open=当前是否有调试窗口；
 *  target=它绑定在谁身上（host=宿主页，web=当前 web 标签的视图）。 */
export interface DevtoolsState {
  open: boolean;
  target: 'host' | 'web' | null;
}

/** settings:get 的载荷：设置本体 + 分区列表（壳分区 + 业务注入分区，含展示名）。 */
export interface SettingsPayload {
  settings: AppSettings;
  sections: Array<{ id: string; label: string }>;
}

export interface IpcMap {
  'app:info': { args: []; result: AppInfo };
  // 切换开发者工具（动态绑定——目标=当前激活页，停靠窗口内 Dock side 用户自选；D17 全模式可用）
  'app:toggle-devtools': { args: []; result: DevtoolsState };
  // 查询调试工具状态（e2e/未来 UI 指示器用；生产恒 { open: false, target: null }）
  'app:devtools-state': { args: []; result: DevtoolsState };
  'app:open-user-data': { args: []; result: { ok: boolean; error?: string } };
  'settings:get': { args: []; result: SettingsPayload };
  'settings:update': { args: [patch: SettingsPatch]; result: SettingsPayload };
  'settings:reset': { args: []; result: SettingsPayload };

  'window:minimize': { args: []; result: { ok: true } };
  'window:maximize': { args: []; result: { maximized: boolean } };
  'window:close': { args: []; result: { ok: true } };
  'window:is-maximized': { args: []; result: { maximized: boolean } };

  // 自绘标题栏菜单：list 返回顶层菜单标签（渲染端零硬编码），popup 在指定坐标弹原生子菜单
  'menu:list': { args: []; result: { items: Array<{ index: number; label: string }> } };
  'menu:popup': { args: [request: { index: number; x: number; y: number }]; result: { ok: true } };
  /** D20/D23：任意条目集的菜单弹出——D23 起为**自绘弹窗窗口**（浅灰置灰样式可控、
   *  e2e 可真实点击；独立子窗口浮于网页之上，无遮挡"跳走"问题）。
   *  at = 触发按钮右下角（渲染端 CSS px，主进程换算屏幕 DIP）；缺省锚到光标。
   *  条目结构与 src/features/shell/navbar-menu.ts 的 MenuItemSpec 结构兼容（shared 不反向依赖 src，按形约定） */
  'menu:popup-items': {
    args: [
      request: {
        items: Array<{ id?: string; label?: string; enabled?: boolean; separator?: boolean }>;
        at?: { x: number; y: number };
      },
    ];
    result: { chosen: string | null };
  };
  /** D23：弹窗内结算选择（id=条目 id；null=取消/Esc）；无待选弹窗 → ok:false（幂等） */
  'menu:choose': { args: [choice: { id: string | null }]; result: { ok: boolean } };

  'tabs:get': { args: []; result: TabsSnapshot };
  'tabs:open': {
    args: [request: { url?: string; featureRoute?: string; terminal?: boolean }];
    result: TabRecord;
  };
  'tabs:close': { args: [request: { tabId: string }]; result: { ok: true } };
  'tabs:activate': { args: [request: { tabId: string }]; result: { ok: true } };

  // 覆盖层遮罩：true = 隐藏 web 视图（快速访问弹框/顶栏下拉伸进内容区时让位），
  // false = 按当前标签恢复（sync 语义）
  'surface:set-occluded': { args: [occluded: boolean]; result: { ok: true } };

  // 地址/导航通道（D12：地址栏行回归、仅 web 标签显示——Navbar 消费 navigate/back/forward/reload；
  // tabs:open 的 url 路径同样经 browser-nav 归一化）
  'browser:navigate': { args: [request: { url: string }]; result: { ok: true; tabId: string } };
  'browser:back': { args: []; result: { ok: boolean } };
  'browser:forward': { args: []; result: { ok: boolean } };
  'browser:reload': { args: []; result: { ok: true } };
  'history:list': { args: [limit?: number]; result: { entries: HistoryEntry[] } };
  'history:clear': { args: []; result: { ok: true } };
  /** D21：切换激活视图的元素选择脚本（注入式，页面侧自治 toggle；无激活 web 视图 → ok:false） */
  'comment:toggle-pick': { args: []; result: { ok: boolean } };
  'browser:zoom': { args: [action: 'in' | 'out' | 'reset' | 'get']; result: { level: number } };
  'browser:open-external': { args: [request: { url: string }]; result: { ok: true } };

  // 终端（D12）：node-pty 在主进程持有真实 shell，xterm 在渲染端呈现；
  // spawn 只在标签已存在时启动（渲染端先订阅 term:data 再 spawn，首屏输出不丢）
  'term:spawn': { args: [request: { tabId: string; cols: number; rows: number }]; result: { ok: true } };
  'term:input': { args: [request: { tabId: string; data: string }]; result: { ok: true } };
  'term:resize': { args: [request: { tabId: string; cols: number; rows: number }]; result: { ok: true } };

  'update:check': { args: []; result: UpdateStatus };
  'update:status': { args: []; result: UpdateStatus };
  'update:quit-and-install': { args: []; result: { ok: true } };
}

export interface EventPayloadMap {
  'settings:changed': SettingsPayload;
  'tabs:state': TabsSnapshot;
  'window:maximize-state': boolean;
  'update:status-changed': UpdateStatus;
  /** 菜单/系统发起的页面跳转（如帮助→工作台），渲染端置 hash 并激活对应 feature 标签；
   *  category 可选：打开设置页时指定分类（菜单「关于」→ 设置-关于） */
  'app:navigate': { route: string; category?: string };
  /** 终端 pty 输出（主进程广播，渲染端按 tabId 写入对应 xterm） */
  'term:data': { tabId: string; data: string };
  /** 浏览历史变更（清除等）→ 空白新标签的「最近」面板重新拉取 */
  'history:changed': { ok: true };
}

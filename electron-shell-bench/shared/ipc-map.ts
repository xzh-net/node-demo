// 每个 IPC 通道的请求/响应契约。
// 与 ipc-channels.ts 一一对应；缺失或多余都会触发 shared/ipc.ts 的编译期断言。

import type { AppSettings, SettingsPatch } from './settings.ts';
import type { TabRecord, TabsSnapshot } from './tab.ts';
import type { UpdateStatus } from './update.ts';

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  electron: string;
  chrome: string;
  node: string;
  /** 打包态判定：渲染端据此决定是否挂 F12 等 dev 专属键位（生产零占用） */
  packaged: boolean;
}

/** settings:get 的载荷：设置本体 + 分区列表（壳分区 + 业务注入分区，含展示名）。 */
export interface SettingsPayload {
  settings: AppSettings;
  sections: Array<{ id: string; label: string }>;
}

export interface IpcMap {
  'app:info': { args: []; result: AppInfo };
  // ping 用于渲染端测量 IPC 往返延迟：回显入参并附主进程时钟。
  'app:ping': { args: [sentAt: number]; result: { echo: number; serverTime: number } };
  // dev 专属：切换开发者工具（主进程按 isPackaged 二次把关，生产恒 { open: false }）
  'app:toggle-devtools': { args: []; result: { open: boolean } };
  'settings:get': { args: []; result: SettingsPayload };
  'settings:update': { args: [patch: SettingsPatch]; result: SettingsPayload };

  'window:minimize': { args: []; result: { ok: true } };
  'window:maximize': { args: []; result: { maximized: boolean } };
  'window:close': { args: []; result: { ok: true } };
  'window:is-maximized': { args: []; result: { maximized: boolean } };

  // 自绘标题栏菜单：list 返回顶层菜单标签（渲染端零硬编码），popup 在指定坐标弹原生子菜单
  'menu:list': { args: []; result: { items: Array<{ index: number; label: string }> } };
  'menu:popup': { args: [request: { index: number; x: number; y: number }]; result: { ok: true } };

  'tabs:get': { args: []; result: TabsSnapshot };
  'tabs:open': { args: [request: { url?: string }]; result: TabRecord };
  'tabs:close': { args: [request: { tabId: string }]; result: { ok: true } };
  'tabs:activate': { args: [request: { tabId: string }]; result: { ok: true } };

  'browser:navigate': { args: [request: { url: string }]; result: { ok: true; tabId: string } };
  'browser:back': { args: []; result: { ok: boolean } };
  'browser:forward': { args: []; result: { ok: boolean } };
  'browser:reload': { args: []; result: { ok: true } };

  'update:check': { args: []; result: UpdateStatus };
  'update:status': { args: []; result: UpdateStatus };
  'update:quit-and-install': { args: []; result: { ok: true } };
}

export interface EventPayloadMap {
  'settings:changed': SettingsPayload;
  'tabs:state': TabsSnapshot;
  'window:maximize-state': boolean;
  'update:status-changed': UpdateStatus;
}

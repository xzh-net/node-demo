// IPC 通道白名单（分域）。
// 规则：新增通道必须先在这里登记，再在 ipc-map.ts 补 args/result 映射——
// 两边任何一处遗漏都会被 shared/ipc.ts 的双向完备性断言在编译期拦下。
// 运行时同源用途：preload 用 INVOKE_CHANNELS / EVENT_CHANNELS 做 allowlist。

export const CHANNELS = {
  app: ['app:info', 'app:toggle-devtools', 'app:devtools-state', 'app:open-user-data'],
  settings: ['settings:get', 'settings:update', 'settings:reset'],
  window: ['window:minimize', 'window:maximize', 'window:close', 'window:is-maximized'],
  menu: ['menu:list', 'menu:popup', 'menu:popup-items', 'menu:choose'],
  tabs: ['tabs:get', 'tabs:open', 'tabs:close', 'tabs:activate'],
  surface: ['surface:set-occluded'],
  browser: ['browser:navigate', 'browser:back', 'browser:forward', 'browser:reload', 'browser:zoom', 'browser:open-external'],
  term: ['term:spawn', 'term:input', 'term:resize'],
  history: ['history:list', 'history:clear'],
  comment: ['comment:toggle-pick'],
  update: ['update:check', 'update:status', 'update:quit-and-install'],
} as const;

export type ChannelGroups = typeof CHANNELS;

/** 可 invoke 的通道联合类型（由 CHANNELS 派生，不手写）。 */
export type InvokeChannel = ChannelGroups[keyof ChannelGroups][number];

/** 运行时白名单（preload 校验用）。 */
export const INVOKE_CHANNELS: readonly InvokeChannel[] = (
  Object.values(CHANNELS) as readonly (readonly InvokeChannel[])[]
).flat();

/** 主进程 → 渲染进程的事件通道（同样受完备性断言约束）。 */
export const EVENT_CHANNELS = [
  'settings:changed',
  'tabs:state',
  'window:maximize-state',
  'update:status-changed',
  'app:navigate',
  'term:data',
  'history:changed',
] as const;

export type EventChannel = (typeof EVENT_CHANNELS)[number];

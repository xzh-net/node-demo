// IPC 契约的编译期完备性证明。
// IpcMapIsComplete / EventMapIsComplete 是非泛型条件类型，声明即求值：
// 通道清单（ipc-channels.ts）与映射表（ipc-map.ts）任何一侧多出或缺失条目，
// 这里的 Expect 约束立即编译失败——这是"漏写契约"的守门人。

import type { InvokeChannel, EventChannel } from './ipc-channels.ts';
import type { IpcMap, EventPayloadMap } from './ipc-map.ts';

type Expect<T extends true> = T;

export type IpcMapIsComplete = [
  Expect<InvokeChannel extends keyof IpcMap ? true : false>,
  Expect<keyof IpcMap extends InvokeChannel ? true : false>,
];

export type EventMapIsComplete = [
  Expect<EventChannel extends keyof EventPayloadMap ? true : false>,
  Expect<keyof EventPayloadMap extends EventChannel ? true : false>,
];

export type InvokeArgs<C extends InvokeChannel> = IpcMap[C]['args'];
export type InvokeResult<C extends InvokeChannel> = IpcMap[C]['result'];
export type EventPayload<C extends EventChannel> = EventPayloadMap[C];

/** 业务经 createShell({ handlers }) 注册的 handler 签名（与 defineHandler 同形）。 */
export type ChannelHandler<C extends InvokeChannel> = (
  args: InvokeArgs<C>,
) => InvokeResult<C> | Promise<InvokeResult<C>>;

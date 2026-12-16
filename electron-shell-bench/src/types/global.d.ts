// 渲染端全局类型：window.shellbench 的形状与 preload.ts 一一对应。
// 类型来源是 shared/ 契约层——渲染端与主进程各自编译校验同一份契约。

import type { InvokeChannel, EventChannel } from '../../shared/ipc-channels.ts';
import type { InvokeArgs, InvokeResult, EventPayload } from '../../shared/ipc.ts';

declare global {
  interface Window {
    shellbench: {
      invoke<C extends InvokeChannel>(channel: C, ...args: InvokeArgs<C>): Promise<InvokeResult<C>>;
      on<C extends EventChannel>(channel: C, handler: (payload: EventPayload<C>) => void): () => void;
    };
  }
}

export {};

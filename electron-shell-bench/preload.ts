// 渲染端唯一的桥：只有 invoke / on 两个泛型方法，零手写通道镜像。
// 通道名即类型（来自 shared/ipc.ts 的派生），运行时再用白名单数组兜一道。

import { contextBridge, ipcRenderer } from 'electron';
import { INVOKE_CHANNELS, EVENT_CHANNELS } from './shared/ipc-channels.ts';
import type { InvokeChannel, EventChannel } from './shared/ipc-channels.ts';
import type { InvokeArgs, InvokeResult, EventPayload } from './shared/ipc.ts';

function invoke<C extends InvokeChannel>(
  channel: C,
  ...args: InvokeArgs<C>
): Promise<InvokeResult<C>> {
  if (!(INVOKE_CHANNELS as readonly string[]).includes(channel)) {
    return Promise.reject(new Error(`shellbench: 未登记的通道 ${String(channel)}`));
  }
  return ipcRenderer.invoke(channel, ...args) as Promise<InvokeResult<C>>;
}

function on<C extends EventChannel>(
  channel: C,
  handler: (payload: EventPayload<C>) => void,
): () => void {
  if (!(EVENT_CHANNELS as readonly string[]).includes(channel)) {
    return () => undefined;
  }
  const listener = (_event: Electron.IpcRendererEvent, payload: EventPayload<C>): void => {
    handler(payload);
  };
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

contextBridge.exposeInMainWorld('shellbench', { invoke, on });

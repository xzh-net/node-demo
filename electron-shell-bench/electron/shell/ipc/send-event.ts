// 事件发送的唯一形态：createSender(getSink) 返回受契约约束的发送函数——
// 通道名与载荷受 EventChannel / EventPayloadMap 约束，写错即编译失败
// （原先是裸 (channel: string, payload: unknown)，打错频道不报错——契约半闭环的补齐）。
// 结构化入参（无 electron 运行时依赖）→ 纯逻辑可单测（同 isDevtoolsUndocked 先例）。

import type { EventChannel } from '../../../shared/ipc-channels.ts';
import type { EventPayload } from '../../../shared/ipc.ts';

/** 发送目标的最小结构（BrowserWindow 结构性兼容）。 */
export interface EventSink {
  isDestroyed(): boolean;
  webContents: { send(channel: string, payload: unknown): void };
}

/** 类型化发送函数：channel 与 payload 按 EventPayloadMap 一一对应。 */
export type EventSender = <C extends EventChannel>(
  channel: C,
  payload: EventPayload<C>,
) => void;

export function createSender(getSink: () => EventSink | null): EventSender {
  return (channel, payload) => {
    const sink = getSink();
    if (sink && !sink.isDestroyed()) {
      sink.webContents.send(channel, payload);
    }
  };
}

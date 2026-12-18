// createSender（主进程 → 渲染端事件发送的唯一形态）：
// - 运行时：目标为空/已销毁则静默跳过（与原 sendEvent 行为一致）
// - 类型：通道与载荷受 EventChannel / EventPayloadMap 约束——
//   两条 @ts-expect-error 是编译期负向断言（tsc -b 校验；写错即"directive 未使用"报错）

import { describe, expect, it } from 'vitest';
import { createSender, type EventSink } from './send-event.ts';

function makeSink(): { sink: EventSink; sent: Array<{ channel: string; payload: unknown }> } {
  const sent: Array<{ channel: string; payload: unknown }> = [];
  const sink: EventSink = {
    isDestroyed: () => false,
    webContents: {
      send: (channel, payload) => sent.push({ channel, payload }),
    },
  };
  return { sink, sent };
}

describe('createSender', () => {
  it('目标存活：按通道与载荷原样发送', () => {
    const { sink, sent } = makeSink();
    const sender = createSender(() => sink);
    sender('window:maximize-state', true);
    sender('app:navigate', { route: '#/' });
    expect(sent).toEqual([
      { channel: 'window:maximize-state', payload: true },
      { channel: 'app:navigate', payload: { route: '#/' } },
    ]);
  });

  it('目标为 null：不发送', () => {
    const { sent } = makeSink();
    const sender = createSender(() => null);
    sender('window:maximize-state', false);
    expect(sent).toEqual([]);
  });

  it('目标已销毁：不发送', () => {
    const sent: Array<{ channel: string; payload: unknown }> = [];
    const destroyed: EventSink = {
      isDestroyed: () => true,
      webContents: { send: (channel, payload) => sent.push({ channel, payload }) },
    };
    const sender = createSender(() => destroyed);
    sender('window:maximize-state', true);
    expect(sent).toEqual([]);
  });

  it('类型：未登记的事件通道必须编译失败', () => {
    const sender = createSender(() => null);
    // @ts-expect-error 通道拼错（settings:chagned）必须被 EventChannel 联合类型拒绝
    expect(() => sender('settings:chagned', {})).not.toThrow();
  });

  it('类型：载荷形状不符必须编译失败', () => {
    const sender = createSender(() => null);
    // @ts-expect-error window:maximize-state 的载荷是 boolean，对象载荷必须被拒绝
    expect(() => sender('window:maximize-state', { nope: true })).not.toThrow();
  });
});

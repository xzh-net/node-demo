import { describe, expect, it } from 'vitest';
import { reduceUpdateEvent } from './updater.ts';
import type { UpdateStatus } from '../../shared/update.ts';

const DISABLED: UpdateStatus = { state: 'disabled' };

describe('reduceUpdateEvent（更新状态机）', () => {
  it('disabled 状态下 check 不改变状态（决议 D4：无 feed 恒禁用）', () => {
    expect(reduceUpdateEvent(DISABLED, { type: 'check' })).toBe(DISABLED);
    expect(reduceUpdateEvent(DISABLED, { type: 'available', version: '9.9.9' })).toEqual({
      state: 'available',
      version: '9.9.9',
      notes: undefined,
    });
    // 注：available/error 类事件仍可到达（防御性），但正常流程下不会从 disabled 触发
  });

  it('正常生命周期：checking → available → progress → downloaded', () => {
    let state: UpdateStatus = { state: 'not-available' };
    state = reduceUpdateEvent(state, { type: 'check' });
    expect(state).toEqual({ state: 'checking' });

    state = reduceUpdateEvent(state, { type: 'available', version: '1.2.0', notes: '修复' });
    expect(state).toEqual({ state: 'available', version: '1.2.0', notes: '修复' });

    state = reduceUpdateEvent(state, { type: 'progress', percent: 42 });
    expect(state).toEqual({ state: 'downloading', percent: 42, version: undefined });

    state = reduceUpdateEvent(state, { type: 'downloaded', version: '1.2.0' });
    expect(state).toEqual({ state: 'downloaded', version: '1.2.0' });
  });

  it('not-available 分支', () => {
    const state = reduceUpdateEvent({ state: 'checking' }, { type: 'not-available' });
    expect(state).toEqual({ state: 'not-available' });
  });

  it('任何阶段出错都进 error（消息保留）', () => {
    const state = reduceUpdateEvent({ state: 'downloading', percent: 10 }, {
      type: 'error',
      message: '网络中断',
    });
    expect(state).toEqual({ state: 'error', message: '网络中断' });
  });
});

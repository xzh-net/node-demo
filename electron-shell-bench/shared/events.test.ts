// 事件载荷 guard（接收侧信任边界）：渲染端收到的推送一律先过 guard 再进镜像 store。
// 与 isTabsSnapshot（shared/tab.ts）同一约定——坏载荷直接丢弃，不抛错不回填。

import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './settings.ts';
import type { SettingsPayload } from './ipc-map.ts';
import { isMaximizeState, isNavigateRequest, isSettingsPayload } from './events.ts';

const validPayload: SettingsPayload = {
  settings: DEFAULT_SETTINGS,
  sections: [
    { id: 'appearance', label: '外观' },
    { id: 'business', label: '业务分区' },
  ],
};

describe('isSettingsPayload', () => {
  it('接受合法载荷（壳分区 + 业务分区）', () => {
    expect(isSettingsPayload(validPayload)).toBe(true);
  });

  it('拒绝 null / 数组 / 缺 settings 根', () => {
    expect(isSettingsPayload(null)).toBe(false);
    expect(isSettingsPayload([])).toBe(false);
    expect(isSettingsPayload({ sections: [] })).toBe(false);
  });

  it('拒绝 settings 分区结构损坏', () => {
    expect(
      isSettingsPayload({
        ...validPayload,
        settings: { ...DEFAULT_SETTINGS, appearance: undefined },
      }),
    ).toBe(false);
    expect(
      isSettingsPayload({
        ...validPayload,
        settings: { ...DEFAULT_SETTINGS, browser: { homepage: 'https://a.b/', maxTabs: '12' } },
      }),
    ).toBe(false);
  });

  it('拒绝 sections 条目结构损坏', () => {
    expect(isSettingsPayload({ ...validPayload, sections: '外观' })).toBe(false);
    expect(isSettingsPayload({ ...validPayload, sections: [{ id: 'a' }] })).toBe(false);
    expect(isSettingsPayload({ ...validPayload, sections: [null] })).toBe(false);
  });

  it('拒绝 D18 新字段损坏（终审 Important#4：terminal 分区 / appearance 新字段 / restoreTabs）', () => {
    const s = DEFAULT_SETTINGS;
    // terminal 分区缺失 / 字段类型错
    expect(
      isSettingsPayload({ ...validPayload, settings: { ...s, terminal: undefined } }),
    ).toBe(false);
    expect(
      isSettingsPayload({
        ...validPayload,
        settings: { ...s, terminal: { fontSize: 'x', fontFamily: '', shell: '' } },
      }),
    ).toBe(false);
    // appearance 新字段类型错
    expect(
      isSettingsPayload({
        ...validPayload,
        settings: { ...s, appearance: { ...s.appearance, palette: 42 } },
      }),
    ).toBe(false);
    expect(
      isSettingsPayload({
        ...validPayload,
        settings: { ...s, appearance: { ...s.appearance, zoom: '100' } },
      }),
    ).toBe(false);
    // restoreTabs 类型错
    expect(
      isSettingsPayload({
        ...validPayload,
        settings: { ...s, browser: { ...s.browser, restoreTabs: 'yes' } },
      }),
    ).toBe(false);
  });
});

describe('isMaximizeState', () => {
  it('只接受 boolean', () => {
    expect(isMaximizeState(true)).toBe(true);
    expect(isMaximizeState(false)).toBe(true);
    expect(isMaximizeState('true')).toBe(false);
    expect(isMaximizeState(1)).toBe(false);
    expect(isMaximizeState(null)).toBe(false);
  });
});

describe('isNavigateRequest', () => {
  it('接受带 # 前缀 hash 路由的载荷', () => {
    expect(isNavigateRequest({ route: '#/' })).toBe(true);
    expect(isNavigateRequest({ route: '#/settings' })).toBe(true);
  });

  it('拒绝缺 route / route 非字符串 / 不带 #/ 前缀', () => {
    expect(isNavigateRequest(null)).toBe(false);
    expect(isNavigateRequest({})).toBe(false);
    expect(isNavigateRequest({ route: 42 })).toBe(false);
    expect(isNavigateRequest({ route: '/settings' })).toBe(false);
    expect(isNavigateRequest({ route: '#settings' })).toBe(false);
  });

  it('接受可选 category（菜单「关于」→ 设置指定分类），非字符串/空串拒绝', () => {
    expect(isNavigateRequest({ route: '#/settings', category: 'about' })).toBe(true);
    expect(isNavigateRequest({ route: '#/settings', category: 42 })).toBe(false);
    expect(isNavigateRequest({ route: '#/settings', category: '' })).toBe(false);
  });
});

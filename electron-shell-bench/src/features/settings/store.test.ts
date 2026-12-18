// 设置镜像 store 的信任边界：applyPayload 先过 isSettingsPayload guard，
// 坏载荷直接丢弃、保持上一份权威状态（与 shell store 的 isTabsSnapshot 同约定）。

import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../shared/settings.ts';
import { useSettingsStore } from './store.ts';

const validPayload = {
  settings: DEFAULT_SETTINGS,
  sections: [{ id: 'appearance', label: '外观' }],
};

describe('settings store · applyPayload', () => {
  it('接受合法载荷并回填', () => {
    useSettingsStore.setState({ settings: null, sections: [] });
    useSettingsStore.getState().applyPayload(validPayload);
    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
    expect(useSettingsStore.getState().sections).toEqual(validPayload.sections);
  });

  it('拒绝坏载荷（保持原状态）', () => {
    useSettingsStore.setState({ settings: null, sections: [] });
    useSettingsStore.getState().applyPayload(null as unknown as typeof validPayload);
    expect(useSettingsStore.getState().settings).toBeNull();
    useSettingsStore.getState().applyPayload({
      settings: 'garbage',
      sections: [],
    } as unknown as typeof validPayload);
    expect(useSettingsStore.getState().settings).toBeNull();
    useSettingsStore.getState().applyPayload({
      ...validPayload,
      sections: [{ id: 'a' }],
    } as unknown as typeof validPayload);
    expect(useSettingsStore.getState().sections).toEqual([]);
  });
});

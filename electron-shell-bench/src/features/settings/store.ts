// 设置镜像（§5.6）：settings:changed 是唯一权威回填通道，
// update() invoke 后同样以返回载荷/事件为准，本地不猜。

import { create } from 'zustand';
import { isSettingsPayload } from '../../../shared/events.ts';
import type { SettingsPatch, AppSettings } from '../../../shared/settings.ts';
import type { SettingsPayload } from '../../../shared/ipc-map.ts';

interface SettingsState {
  settings: AppSettings | null;
  sections: Array<{ id: string; label: string }>;
  applyPayload(payload: SettingsPayload): void;
  update(patch: SettingsPatch): Promise<void>;
  /** 重置为出厂默认（D18，settings:reset） */
  reset(): Promise<void>;
}

export const useSettingsStore = create<SettingsState>(set => ({
  settings: null,
  sections: [],

  applyPayload(payload) {
    if (!isSettingsPayload(payload)) return; // 信任边界：坏载荷丢弃，保持上一份权威状态
    set({ settings: payload.settings, sections: payload.sections });
  },
  async update(patch) {
    const payload = await window.shellbench.invoke('settings:update', patch);
    set({ settings: payload.settings, sections: payload.sections });
  },
  async reset() {
    const payload = await window.shellbench.invoke('settings:reset');
    set({ settings: payload.settings, sections: payload.sections });
  },
}));

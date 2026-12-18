// 事件载荷 guard（EventPayloadMap 的运行时对应物，接收侧信任边界）：
// 渲染端收到的推送先过 guard 再进镜像 store——坏载荷丢弃（保持上一份权威状态），
// 与 shared/tab.ts 的 isTabsSnapshot 同一约定。只做形状校验，不做净化（净化归 sanitize）。

import type { SettingsPayload } from './ipc-map.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** settings:changed 载荷：settings 五个分区齐全且字段类型正确 + sections 形状正确。 */
export function isSettingsPayload(value: unknown): value is SettingsPayload {
  if (!isRecord(value)) return false;
  const settings = value.settings;
  if (!isRecord(settings)) return false;

  const appearance = settings.appearance;
  const windowSection = settings.window;
  const updateSection = settings.update;
  const browser = settings.browser;
  const shortcuts = settings.shortcuts;
  const shapeOk =
    isRecord(appearance) &&
    typeof appearance.theme === 'string' &&
    isRecord(windowSection) &&
    typeof windowSection.closeBehavior === 'string' &&
    isRecord(updateSection) &&
    typeof updateSection.autoCheck === 'boolean' &&
    isRecord(browser) &&
    typeof browser.homepage === 'string' &&
    typeof browser.maxTabs === 'number' &&
    isRecord(shortcuts) &&
    typeof shortcuts.newTab === 'string';
  if (!shapeOk) return false;

  return (
    Array.isArray(value.sections) &&
    value.sections.every(
      section =>
        isRecord(section) &&
        typeof section.id === 'string' &&
        typeof section.label === 'string',
    )
  );
}

/** window:maximize-state 载荷：仅 boolean。 */
export function isMaximizeState(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

/** app:navigate 载荷：{ route }，route 必须是以 #/ 开头的 hash 路由。 */
export function isNavigateRequest(value: unknown): value is { route: string } {
  return isRecord(value) && typeof value.route === 'string' && value.route.startsWith('#/');
}

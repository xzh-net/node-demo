// menu:popup-items（任意条目集原生弹出）的纯逻辑，electron 运行时无关：
// - buildPopupTemplate：渲染端条目（navbar-menu.ts 构造，单测锁定内容）→ Electron 菜单模板
//   （id/label/enabled 映射；separator=true 在条目前插分隔线、首项忽略；无 id 不挂 click）
// - createSettler：选择（click）与关闭（menu-did-close）的竞态结算——幂等、先到先得。
//   依赖 Electron 派发顺序时以"click 先于 did-close"为前提（menu.ts 胶水层已注释），
//   settle 幂等保证两条路径任一先到都不会把已选值覆盖成 null。

import type { MenuItemConstructorOptions } from 'electron';

/** 渲染端传入的条目结构（与 shared/ipc-map.ts 的 menu:popup-items 契约按形对齐）。 */
export interface PopupItemSpec {
  id?: string;
  label?: string;
  enabled?: boolean;
  /** true = 在本条目前画一条分隔线（首项不画） */
  separator?: boolean;
}

/** 条目 → 菜单模板；onPick 收选中项 id（仅挂给有 id 的条目）。 */
export function buildPopupTemplate(
  items: readonly PopupItemSpec[],
  onPick: (id: string) => void,
): MenuItemConstructorOptions[] {
  const template: MenuItemConstructorOptions[] = [];
  for (const item of items) {
    if (item.separator && template.length > 0) {
      template.push({ type: 'separator' });
    }
    const id = item.id;
    template.push({
      id,
      label: item.label ?? '',
      enabled: item.enabled !== false,
      click:
        id !== undefined
          ? () => {
              onPick(id);
            }
          : undefined,
    });
  }
  return template;
}

/** 幂等结算器：首次 settle 生效，其后忽略（选择/取消竞态防护）。 */
export function createSettler<T>(): { promise: Promise<T>; settle(value: T): void } {
  let resolveFn!: (value: T) => void;
  const promise = new Promise<T>(resolve => {
    resolveFn = resolve;
  });
  let settled = false;
  return {
    promise,
    settle(value: T): void {
      if (settled) return;
      settled = true;
      resolveFn(value);
    },
  };
}

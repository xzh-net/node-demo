// menu:popup-items 的纯逻辑（模板构造 + 幂等结算）：
// 原生菜单项无法被自动化点击（平台限制）——模板映射与选择/取消竞态全在此单测锁定，
// menu.ts 的 handler 只做 参数校验 → buildPopupTemplate → popup → await 四步胶水。

import { describe, expect, it, vi } from 'vitest';
import { buildPopupTemplate, createSettler } from './menu-popup-items.ts';

describe('buildPopupTemplate（条目 → Electron 菜单模板）', () => {
  it('id/label/enabled 映射，click 命中 onPick(id)', () => {
    const onPick = vi.fn();
    const template = buildPopupTemplate(
      [
        { id: 'a', label: '甲' },
        { id: 'b', label: '乙', enabled: false },
      ],
      onPick,
    );
    expect(template).toHaveLength(2);
    expect(template[0]).toMatchObject({ id: 'a', label: '甲', enabled: true });
    expect(template[1]).toMatchObject({ id: 'b', label: '乙', enabled: false });
    (template[0].click as unknown as () => void)();
    expect(onPick).toHaveBeenCalledWith('a');
  });

  it('separator=true 在条目前插分隔线；首项分隔线忽略（不以线开头）', () => {
    const template = buildPopupTemplate(
      [
        { id: 'x', label: 'X', separator: true }, // 首项：忽略
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B', separator: true },
      ],
      vi.fn(),
    );
    expect(template.map(entry => entry.type ?? 'item')).toEqual([
      'item',
      'item',
      'separator',
      'item',
    ]);
  });

  it('无 id 条目不挂 click（占位/脏数据防穿透到分发）', () => {
    const onPick = vi.fn();
    const template = buildPopupTemplate([{ label: '占位' }], onPick);
    expect(template[0].click).toBeUndefined();
    expect(template[0].enabled).toBe(true);
  });
});

describe('createSettler（选择/取消竞态的幂等结算）', () => {
  it('先到先得：click(id) 之后的 did-close null 被忽略', async () => {
    const settler = createSettler<string | null>();
    settler.settle('h1');
    settler.settle(null);
    await expect(settler.promise).resolves.toBe('h1');
  });

  it('取消路径：只结算 null', async () => {
    const settler = createSettler<string | null>();
    settler.settle(null);
    await expect(settler.promise).resolves.toBeNull();
  });
});

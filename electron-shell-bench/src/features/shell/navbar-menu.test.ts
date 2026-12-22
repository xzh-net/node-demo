// 地址栏右侧菜单（D20 用户截图六项）：条目构造与动作分发为纯函数——
// 原生弹出菜单项无法被 e2e 自动点击（平台限制），内容与分发逻辑全部在此单测锁定。

import { describe, expect, it, vi } from 'vitest';
import { buildMoreItems, dispatchMore, type MoreOps } from './navbar-menu.ts';

describe('buildMoreItems（... 菜单六项，用户截图裁定）', () => {
  it('六项齐全、分组分隔与截图一致', () => {
    const items = buildMoreItems({ hasUrl: true, level: 2 });
    const labels = items.filter(i => 'label' in i).map(i => i.label);
    expect(labels).toEqual(['放大', '缩小', '重置缩放', '复制链接', '在浏览器中打开', '清除历史记录']);
    // 分隔线：复制链接前一组、清除历史前一组
    expect(items.filter(i => 'separator' in i)).toHaveLength(2);
    expect(items[3].separator).toBe(true); // 复制链接前
    expect(items[5].separator).toBe(true); // 清除历史前
  });

  it('重置缩放：level=0 灰态、非0 可用（截图灰态语义）', () => {
    const atZero = buildMoreItems({ hasUrl: true, level: 0 });
    expect(atZero.find(i => 'id' in i && i.id === 'zoom-reset')?.enabled).toBe(false);
    const zoomed = buildMoreItems({ hasUrl: true, level: 1 });
    expect(zoomed.find(i => 'id' in i && i.id === 'zoom-reset')?.enabled).toBe(true);
  });

  it('无地址（空白标签）：除清除历史记录外全部禁用（2026-12-22 用户裁定）', () => {
    const items = buildMoreItems({ hasUrl: false, level: 0 });
    expect(items.find(i => 'id' in i && i.id === 'zoom-in')?.enabled).toBe(false);
    expect(items.find(i => 'id' in i && i.id === 'zoom-out')?.enabled).toBe(false);
    expect(items.find(i => 'id' in i && i.id === 'zoom-reset')?.enabled).toBe(false);
    expect(items.find(i => 'id' in i && i.id === 'copy')?.enabled).toBe(false);
    expect(items.find(i => 'id' in i && i.id === 'external')?.enabled).toBe(false);
    expect(items.find(i => 'id' in i && i.id === 'clear')?.enabled).toBe(true); // 唯一可点
  });

  it('有地址：缩放/复制/打开可用（重置仍受 level=0 灰态），清除恒可用', () => {
    const items = buildMoreItems({ hasUrl: true, level: 0 });
    expect(items.find(i => 'id' in i && i.id === 'zoom-in')?.enabled).toBe(true);
    expect(items.find(i => 'id' in i && i.id === 'zoom-out')?.enabled).toBe(true);
    expect(items.find(i => 'id' in i && i.id === 'zoom-reset')?.enabled).toBe(false);
    expect(items.find(i => 'id' in i && i.id === 'copy')?.enabled).toBe(true);
    expect(items.find(i => 'id' in i && i.id === 'external')?.enabled).toBe(true);
    expect(items.find(i => 'id' in i && i.id === 'clear')?.enabled).toBe(true);
  });
});

describe('dispatchMore（动作分发）', () => {
  const makeOps = (): MoreOps & Record<string, ReturnType<typeof vi.fn>> => ({
    zoom: vi.fn(),
    copyLink: vi.fn(),
    openExternal: vi.fn(),
    clearHistory: vi.fn(),
  });

  it('六个 id 各自命中正确动作', () => {
    const ops = makeOps();
    dispatchMore('zoom-in', ops);
    dispatchMore('zoom-out', ops);
    dispatchMore('zoom-reset', ops);
    dispatchMore('copy', ops);
    dispatchMore('external', ops);
    dispatchMore('clear', ops);
    expect(ops.zoom).toHaveBeenNthCalledWith(1, 'in');
    expect(ops.zoom).toHaveBeenNthCalledWith(2, 'out');
    expect(ops.zoom).toHaveBeenNthCalledWith(3, 'reset');
    expect(ops.copyLink).toHaveBeenCalledTimes(1);
    expect(ops.openExternal).toHaveBeenCalledTimes(1);
    expect(ops.clearHistory).toHaveBeenCalledTimes(1);
  });

  it('未知 id 静默忽略（防脏选择穿透）', () => {
    const ops = makeOps();
    expect(() => dispatchMore('nope', ops)).not.toThrow();
    expect(ops.zoom).not.toHaveBeenCalled();
  });
});

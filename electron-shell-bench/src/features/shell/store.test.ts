// 标签/窗口镜像 store 的信任边界：setMaximized 只接受 boolean，
// 坏载荷（IPC 推错形状）直接丢弃、不改状态——与 applySnapshot 的 isTabsSnapshot 同约定。

import { describe, expect, it } from 'vitest';
import { useShellStore } from './store.ts';

describe('shell store · setMaximized', () => {
  it('接受 boolean 并更新状态', () => {
    useShellStore.setState({ maximized: false });
    useShellStore.getState().setMaximized(true);
    expect(useShellStore.getState().maximized).toBe(true);
  });

  it('拒绝非 boolean 载荷（保持原状态）', () => {
    useShellStore.setState({ maximized: false });
    useShellStore.getState().setMaximized('true' as unknown as boolean);
    expect(useShellStore.getState().maximized).toBe(false);
    useShellStore.getState().setMaximized(1 as unknown as boolean);
    expect(useShellStore.getState().maximized).toBe(false);
    useShellStore.getState().setMaximized(null as unknown as boolean);
    expect(useShellStore.getState().maximized).toBe(false);
  });
});

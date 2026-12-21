// popupCoords：界面缩放下的菜单弹出坐标（终审 Important#2 回归锁）

import { describe, expect, it } from 'vitest';
import { popupCoords } from './menu-coords.ts';

describe('popupCoords', () => {
  it('100% 缩放恒等', () => {
    expect(popupCoords(80, 40, 1)).toEqual({ x: 80, y: 40 });
  });

  it('150% 缩放：CSS px 乘回 zoomFactor 得窗口 DIP', () => {
    expect(popupCoords(80, 40, 1.5)).toEqual({ x: 120, y: 60 });
  });

  it('50% 缩放：反向缩小', () => {
    expect(popupCoords(100, 50, 0.5)).toEqual({ x: 50, y: 25 });
  });
});

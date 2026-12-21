// view-bounds 纯函数：WebContentsView 铺排几何——两行 chrome（72，D11）之下、左竖栏之右。
// 抽纯函数的原因：仓库单测环境（node）从不 import electron，几何规则必须可独立验证。
// 对应计划 Task 1（RED：模块尚不存在）。

import { describe, expect, it } from 'vitest';
import { computeViewBounds } from './view-bounds.ts';
import { RAIL_WIDTH } from '../../../shared/settings.ts';

describe('computeViewBounds', () => {
  it('铺在两行 chrome（72）之下、左竖栏（60）之右', () => {
    expect(computeViewBounds([1200, 800], 72, 60)).toEqual({
      x: 60,
      y: 72,
      width: 1140,
      height: 728,
    });
  });

  it('窗口过矮时高度退化为 0 而非负数', () => {
    const bounds = computeViewBounds([100, 50], 72, 60);
    expect(bounds.height).toBe(0);
    expect(bounds.width).toBe(40);
  });

  it('x 与 RAIL_WIDTH 常量同源（锁定 60，防单侧改动）', () => {
    expect(RAIL_WIDTH).toBe(60);
    expect(computeViewBounds([800, 600], 72, RAIL_WIDTH).x).toBe(RAIL_WIDTH);
  });

  it('zoomFactor 缩放让位（D18：界面缩放非 100% 时 chrome/竖栏 DIP 随之缩放，评审 Q2）', () => {
    expect(computeViewBounds([1200, 800], 72, 60, 1.25)).toEqual({
      x: 75,
      y: 90,
      width: 1125,
      height: 710,
    });
    expect(computeViewBounds([1200, 800], 108, 60, 0.5)).toEqual({
      x: 30,
      y: 54,
      width: 1170,
      height: 746,
    });
    expect(computeViewBounds([1200, 800], 72, 60)).toEqual({
      x: 60,
      y: 72,
      width: 1140,
      height: 728,
    }); // 默认 zoom=1 行为不变
  });
});

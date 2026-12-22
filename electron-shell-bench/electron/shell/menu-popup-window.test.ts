// D23 自绘菜单弹窗几何（纯函数）：锚点=按钮右下角（屏幕 DIP），
// 卡片右缘对齐锚点、顶边在锚点下 4px；阴影留白 MARGIN；右/下/上越界钳制与翻转。

import { describe, expect, it } from 'vitest';
import { CARD_W, popupWindowBounds } from './menu-popup-window.ts';

const area = { x: 0, y: 0, width: 1536, height: 864 };

describe('popupWindowBounds（自绘菜单窗口定位）', () => {
  it('常规：6 行 2 分隔线的窗口尺寸与锚点定位（卡片右缘对齐锚点、下移4px）', () => {
    // cardH = 6*30 + 2*9 + 2*6 = 210；窗口 = 卡片 + 2*18 阴影留白
    const b = popupWindowBounds({ x: 1100, y: 140 }, 6, 2, area);
    expect(b.width).toBe(CARD_W + 36);
    expect(b.height).toBe(210 + 36);
    expect(b.x).toBe(1100 - CARD_W - 18); // 卡片右缘 = 锚点 x
    expect(b.y).toBe(140 + 4 - 18); // 卡片顶 = 锚点下 4px
  });

  it('右缘越界：钳进工作区（右边距 4px）', () => {
    const b = popupWindowBounds({ x: 1530, y: 140 }, 6, 2, area);
    expect(b.x + b.width).toBeLessThanOrEqual(area.width - 4);
    expect(b.x).toBe(area.width - b.width - 4);
  });

  it('下缘越界：翻转到锚点上方（卡片底 = 锚点上 4px）', () => {
    const b = popupWindowBounds({ x: 800, y: 800 }, 6, 2, area);
    // 上翻：卡片底=800-4 → 窗口 y = 800-4-210-18
    expect(b.y).toBe(800 - 4 - 210 - 18);
    expect(b.y + b.height).toBeLessThanOrEqual(area.height - 4);
  });

  it('顶缘过近：钳到工作区顶部 4px（不为负）', () => {
    const b = popupWindowBounds({ x: 600, y: 10 }, 6, 2, area);
    expect(b.y).toBeGreaterThanOrEqual(area.y + 4);
  });

  it('行数决定高度（3 行 1 分隔 → cardH=3*30+9+12=111）', () => {
    const b = popupWindowBounds({ x: 600, y: 300 }, 3, 1, area);
    expect(b.height).toBe(111 + 36);
  });
});

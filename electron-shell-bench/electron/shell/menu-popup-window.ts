// D23 自绘菜单弹窗的窗口几何（纯函数，可单测）：
// - 卡片宽固定 CARD_W；高 = 行数*ROW_H + 分隔线*SEP_H + 上下内衬（行高/分隔/衬垫常量）
// - 窗口 = 卡片 + 四周 MARGIN 留白（透明窗口内放圆角卡片 + 投影，留白容纳阴影不被裁）
// - 锚点 = 触发按钮右下角（屏幕 DIP）：卡片右缘对齐锚点 x、顶边在锚点下 ANCHOR_GAP
// - 越界：右/左钳进工作区（边距 4px）；下缘放不下 → 翻转到锚点上方；顶部过近 → 钳到 4px

export const CARD_W = 240;
const ROW_H = 30;
const SEP_H = 9;
const CARD_PAD_Y = 6;
export const MARGIN = 18;
const ANCHOR_GAP = 4;
const EDGE = 4;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 按条目构成算卡片高度（行 = 条目数；分隔线 = 带 separator 标记的条目数）。 */
export function cardHeight(itemCount: number, separatorCount: number): number {
  return CARD_PAD_Y * 2 + itemCount * ROW_H + separatorCount * SEP_H;
}

/** 锚点（按钮右下角，屏幕 DIP）→ 弹窗窗口 bounds（含越界钳制/下缘上翻）。 */
export function popupWindowBounds(
  anchor: { x: number; y: number },
  itemCount: number,
  separatorCount: number,
  workArea: Area,
): Rect {
  const cardH = cardHeight(itemCount, separatorCount);
  const width = CARD_W + MARGIN * 2;
  const height = cardH + MARGIN * 2;

  let x = anchor.x - CARD_W - MARGIN; // 卡片右缘 = 锚点 x
  let y = anchor.y + ANCHOR_GAP - MARGIN; // 卡片顶 = 锚点下 4px

  // 下缘放不下 → 翻转到锚点上方（卡片底 = 锚点上 4px）
  if (y + height > workArea.y + workArea.height - EDGE) {
    y = anchor.y - ANCHOR_GAP - cardH - MARGIN;
  }
  // 钳制：左右下顶部都不出工作区
  x = Math.max(workArea.x + EDGE, Math.min(x, workArea.x + workArea.width - width - EDGE));
  y = Math.max(workArea.y + EDGE, y);

  return { x: Math.round(x), y: Math.round(y), width, height };
}

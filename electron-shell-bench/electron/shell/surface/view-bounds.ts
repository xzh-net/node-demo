// WebContentsView 铺排几何（纯函数，可独立单测——本目录其他模块多依赖 electron 运行时）。
// 规则：视图铺在 chrome 顶让位（两行 72；web 标签激活时 +地址栏行 = 108）之下、
// 左竖栏（RAIL_WIDTH）之右；高度退化保护：窗口矮于顶让位时高度为 0 而非负数。
// （setBounds 收到负值会抛）
// D18 界面缩放：zoom ≠ 1 时宿主渲染层 chrome/竖栏的 DIP 尺寸按 zoomFactor 缩放，
// 让位量必须同步（评审 Q2）——否则非 100% 下视图与 chrome/竖栏错位。

/** @param size 窗口内容区 [width, height] @param chromeHeight 顶让位高度（两行 72；web 激活 108，未缩放基准值）
 *  @param railWidth 左竖栏宽度（未缩放基准值） @param zoom 界面缩放因子（settings.appearance.zoom/100） */
export function computeViewBounds(
  size: readonly [number, number],
  chromeHeight: number,
  railWidth: number,
  zoom = 1,
): { x: number; y: number; width: number; height: number } {
  const [contentWidth, contentHeight] = size;
  const x = railWidth * zoom;
  const y = chromeHeight * zoom;
  return {
    x,
    y,
    width: Math.max(0, contentWidth - x),
    height: Math.max(0, contentHeight - y),
  };
}

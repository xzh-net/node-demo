// WebContentsView 铺排几何（纯函数，可独立单测——本目录其他模块多依赖 electron 运行时）。
// 规则：视图铺在两行 chrome（CHROME_HEIGHT，D11 后 72）之下、左竖栏（RAIL_WIDTH）之右；
// 高度退化保护：窗口矮于 chrome 时高度为 0 而非负数（setBounds 收到负值会抛）。

/** @param size 窗口内容区 [width, height] @param chromeHeight 两行 chrome 总高 @param railWidth 左竖栏宽度 */
export function computeViewBounds(
  size: readonly [number, number],
  chromeHeight: number,
  railWidth: number,
): { x: number; y: number; width: number; height: number } {
  const [contentWidth, contentHeight] = size;
  return {
    x: railWidth,
    y: chromeHeight,
    width: Math.max(0, contentWidth - railWidth),
    height: Math.max(0, contentHeight - chromeHeight),
  };
}

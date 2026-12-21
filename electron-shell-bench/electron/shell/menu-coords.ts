// 菜单弹出坐标换算（纯函数，可独立单测——终审 Important#2）：
// 渲染端 getBoundingClientRect 返回 CSS px（界面缩放后 = 窗口 DIP / zoomFactor），
// 原生 Menu.popup 接收窗口 DIP 坐标——非 100% 缩放时必须乘回 zoomFactor。

export function popupCoords(
  x: number,
  y: number,
  zoomFactor: number,
): { x: number; y: number } {
  return { x: Math.round(x * zoomFactor), y: Math.round(y * zoomFactor) };
}

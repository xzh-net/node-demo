// 窗口状态的纯函数层（I/O 分离，vitest 直测）：
// - sanitize：磁盘来的每个字段单独降级，越界数值夹紧
// - 可见性：矩形必须与任一显示器工作区相交，否则丢弃坐标交给系统居中
//   （防"上次在已拔掉的副屏上，窗口开在屏幕外"的经典问题）

export interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized: boolean;
}

export interface DisplayArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MIN_WIDTH = 960;
export const MIN_HEIGHT = 640;
const MAX_DIMENSION = 10_000;
const MAX_POSITION = 20_000;

function asFiniteInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 任意输入 → 合法 WindowBounds（字段级降级，绝不整体抛错）。 */
export function sanitizeWindowState(input: unknown, fallback: WindowBounds): WindowBounds {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { ...fallback };
  }
  const raw = input as Partial<WindowBounds>;

  const width = asFiniteInt(raw.width) ?? fallback.width;
  const height = asFiniteInt(raw.height) ?? fallback.height;
  const x = asFiniteInt(raw.x);
  const y = asFiniteInt(raw.y);

  return {
    width: clamp(width, MIN_WIDTH, MAX_DIMENSION),
    height: clamp(height, MIN_HEIGHT, MAX_DIMENSION),
    ...(x !== null && y !== null
      ? { x: clamp(x, -MAX_POSITION, MAX_POSITION), y: clamp(y, -MAX_POSITION, MAX_POSITION) }
      : {}),
    maximized: raw.maximized === true,
  };
}

/** 窗口矩形是否与任一显示器工作区相交（至少露出一个角）。 */
export function isVisibleOn(bounds: WindowBounds, displays: readonly DisplayArea[]): boolean {
  if (bounds.x === undefined || bounds.y === undefined) return true; // 未指定坐标 = 系统定位
  const right = bounds.x + bounds.width;
  const bottom = bounds.y + bounds.height;
  return displays.some(
    display =>
      bounds.x! < display.x + display.width &&
      right > display.x &&
      bounds.y! < display.y + display.height &&
      bottom > display.y,
  );
}

/** 越界处理：不可见则丢弃 x/y（系统按默认位置显示），尺寸始终保留。 */
export function fitToDisplays(
  bounds: WindowBounds,
  displays: readonly DisplayArea[],
): WindowBounds {
  if (isVisibleOn(bounds, displays)) return bounds;
  const { x: _x, y: _y, ...rest } = bounds;
  return rest;
}

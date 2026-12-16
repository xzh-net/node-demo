import { describe, expect, it } from 'vitest';
import {
  MIN_HEIGHT,
  MIN_WIDTH,
  fitToDisplays,
  isVisibleOn,
  sanitizeWindowState,
} from './window-state-core.ts';
import type { DisplayArea } from './window-state-core.ts';

const FALLBACK = { width: 1280, height: 800, maximized: false };

const SINGLE_DISPLAY: DisplayArea[] = [{ x: 0, y: 0, width: 1920, height: 1040 }];

describe('sanitizeWindowState', () => {
  it('非法输入整体回退默认', () => {
    expect(sanitizeWindowState(null, FALLBACK)).toEqual(FALLBACK);
    expect(sanitizeWindowState('junk', FALLBACK)).toEqual(FALLBACK);
    expect(sanitizeWindowState([1], FALLBACK)).toEqual(FALLBACK);
  });

  it('尺寸夹紧到窗口最小值之上、荒谬值之下', () => {
    expect(sanitizeWindowState({ width: 10, height: 5 }, FALLBACK)).toEqual({
      width: MIN_WIDTH,
      height: MIN_HEIGHT,
      maximized: false,
    });
    expect(sanitizeWindowState({ width: 99999, height: 99999 }, FALLBACK).width).toBeLessThanOrEqual(
      10_000,
    );
  });

  it('坐标非整数/非有限数时丢弃坐标（交给系统定位）', () => {
    const result = sanitizeWindowState(
      { width: 1280, height: 800, x: Number.NaN, y: 10 },
      FALLBACK,
    );
    expect(result.x).toBeUndefined();
    expect(result.y).toBeUndefined();
    expect(result.width).toBe(1280);
  });

  it('坐标四舍五入为整数', () => {
    const result = sanitizeWindowState(
      { width: 1280, height: 800, x: 10.7, y: -3.2 },
      FALLBACK,
    );
    expect(result.x).toBe(11);
    expect(result.y).toBe(-3);
  });

  it('maximized 只认严格 true', () => {
    expect(sanitizeWindowState({ maximized: 'yes' }, FALLBACK).maximized).toBe(false);
    expect(sanitizeWindowState({ maximized: true }, FALLBACK).maximized).toBe(true);
  });
});

describe('isVisibleOn / fitToDisplays', () => {
  it('窗口在单屏内 → 可见', () => {
    expect(isVisibleOn({ x: 100, y: 100, width: 800, height: 600, maximized: false }, SINGLE_DISPLAY)).toBe(true);
  });

  it('窗口完全在屏幕外（拔掉的副屏）→ 不可见', () => {
    expect(
      isVisibleOn({ x: 5000, y: 5000, width: 800, height: 600, maximized: false }, SINGLE_DISPLAY),
    ).toBe(false);
  });

  it('部分露出也算可见（相交判定）', () => {
    expect(
      isVisibleOn({ x: 1900, y: 1000, width: 800, height: 600, maximized: false }, SINGLE_DISPLAY),
    ).toBe(true);
  });

  it('未指定坐标 → 视为系统定位，可见', () => {
    expect(isVisibleOn({ width: 800, height: 600, maximized: false }, SINGLE_DISPLAY)).toBe(true);
  });

  it('越界时丢弃坐标、保留尺寸', () => {
    const fitted = fitToDisplays(
      { x: 5000, y: 5000, width: 800, height: 600, maximized: false },
      SINGLE_DISPLAY,
    );
    expect(fitted.x).toBeUndefined();
    expect(fitted.y).toBeUndefined();
    expect(fitted.width).toBe(800);
    expect(fitted.height).toBe(600);
  });

  it('可见时原样返回', () => {
    const bounds = { x: 10, y: 10, width: 800, height: 600, maximized: false };
    expect(fitToDisplays(bounds, SINGLE_DISPLAY)).toEqual(bounds);
  });
});

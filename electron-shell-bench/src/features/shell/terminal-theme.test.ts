// 终端配色（按主题适配）：resolveDark 的主题语义 + terminalPalette 的 token 接线。
// 深色沿用机身 graphite（现状不回归），浅色换雾白底 + 机身深字（可读性用亮度断言锁住）。

import { describe, expect, it } from 'vitest';
import { SURFACES } from '../../../shared/palette.ts';
import { resolveDark, terminalPalette } from './terminal-theme.ts';

// 色值断言与实现同源 shared/palette.ts（D18 唯一来源；config 已改为 var 映射不可读 hex）
const graphite = SURFACES.graphite.graphite;
const mist = SURFACES.graphite.mist;

/** sRGB 相对亮度（0=黑 1=白），用于锁对比度下限 */
function luminance(hex: string): number {
  const n = hex.replace('#', '');
  const channels = [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('terminal-theme（终端背景按主题适配）', () => {
  it('resolveDark：dark/light 直取，system 与未设置跟随系统', () => {
    expect(resolveDark('dark', false)).toBe(true);
    expect(resolveDark('light', true)).toBe(false);
    expect(resolveDark('system', true)).toBe(true);
    expect(resolveDark('system', false)).toBe(false);
    expect(resolveDark(undefined, true)).toBe(true);
    expect(resolveDark(undefined, false)).toBe(false);
  });

  it('深色：机身 graphite 底 + 浅色字（现状不回归），容器 bg-graphite', () => {
    const p = terminalPalette(true);
    expect(p.xterm.background).toBe(graphite);
    expect(p.xterm.foreground).toBe('#E2E8F0');
    expect(p.xterm.cursor).toBe('#E2E8F0');
    expect(p.containerClass).toContain('bg-graphite');
  });

  it('浅色：雾白底 + 机身深字，容器 bg-mist，与深色全套不同', () => {
    const dark = terminalPalette(true);
    const light = terminalPalette(false);
    expect(light.xterm.background).toBe(mist);
    expect(light.xterm.foreground).toBe(graphite);
    expect(light.xterm.cursor).toBe(graphite);
    expect(light.containerClass).toContain('bg-mist');
    expect(light.xterm.background).not.toBe(dark.xterm.background);
    expect(light.xterm.foreground).not.toBe(dark.xterm.foreground);
    expect(light.containerClass).not.toBe(dark.containerClass);
  });

  it('两季对比度下限：底与字的亮度差 ≥ 0.35（浅底深字 / 深底浅字）', () => {
    for (const dark of [true, false]) {
      const p = terminalPalette(dark);
      const gap = Math.abs(luminance(p.xterm.background!) - luminance(p.xterm.foreground!));
      expect(gap).toBeGreaterThanOrEqual(0.35);
    }
  });

  it('terminalPalette 跟随整机调色板（终审 Important#3）：sand/neutral 底与字随 SURFACES', () => {
    const sandDark = terminalPalette(true, 'sand');
    expect(sandDark.xterm.background).toBe(SURFACES.sand.graphite);
    expect(sandDark.xterm.foreground).toBe('#E2E8F0'); // 深色前景恒定
    const sandLight = terminalPalette(false, 'sand');
    expect(sandLight.xterm.background).toBe(SURFACES.sand.mist);
    expect(sandLight.xterm.foreground).toBe(SURFACES.sand.graphite);
    const neutral = terminalPalette(false, 'neutral');
    expect(neutral.xterm.background).toBe(SURFACES.neutral.mist);
    // 默认参数 = graphite（既有调用不回归）
    expect(terminalPalette(true)).toEqual(terminalPalette(true, 'graphite'));
  });
});

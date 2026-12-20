// 终端配色（按主题适配）：resolveDark 的主题语义 + terminalPalette 的 token 接线。
// 深色沿用机身 graphite（现状不回归），浅色换雾白底 + 机身深字（可读性用亮度断言锁住）。

import { describe, expect, it } from 'vitest';
import tailwindConfig from '../../../tailwind.config.ts';
import { resolveDark, terminalPalette } from './terminal-theme.ts';

const colors = (tailwindConfig.theme?.extend?.colors ?? {}) as Record<string, unknown>;
const graphite = (colors.graphite as { DEFAULT: string }).DEFAULT;
const mist = colors.mist as string;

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
});

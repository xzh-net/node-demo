// 色板唯一来源（D18，评审 Q4 裁定）：渲染端 CSS 变量与主进程窗口/视图底色都从本模块取——
// 单一来源防漂移（index.css 不再有静态色值表）；默认套必须等于历史 token 值（不回归）。

import { describe, expect, it } from 'vitest';
import { SIGNALS, SURFACES, cssVars } from './palette.ts';

describe('palette（D18 色板唯一来源）', () => {
  it('默认调色板 = 既有 graphite/mist token 值（不回归）', () => {
    expect(SURFACES.graphite).toEqual({
      mist: '#F4F6F9',
      graphite: '#1E2A38',
      graphite700: '#2A3949',
      graphite800: '#1B2634',
      graphite900: '#141D27',
    });
  });

  it('默认强调色 = 既有 signal token 值（不回归）', () => {
    expect(SIGNALS.signal).toEqual({
      DEFAULT: '#0D9488',
      50: '#F0FDFA',
      100: '#CCFBF1',
      400: '#2DD4BF',
      500: '#14B8A6',
      600: '#0D9488',
      700: '#0F766E',
    });
  });

  it('三套表面色与三套强调色互不相同（选择有实义）', () => {
    const mists = Object.values(SURFACES).map(tokens => tokens.mist);
    expect(new Set(mists).size).toBe(3);
    const signals = Object.values(SIGNALS).map(tokens => tokens.DEFAULT);
    expect(new Set(signals).size).toBe(3);
  });

  it('cssVars 产出全部 CSS 变量且与表同源', () => {
    const vars = cssVars('neutral', 'indigo');
    expect(Object.keys(vars)).toHaveLength(12); // mist + graphite×4 + signal×7
    expect(vars['--mist']).toBe(SURFACES.neutral.mist);
    expect(vars['--graphite-900']).toBe(SURFACES.neutral.graphite900);
    expect(vars['--signal']).toBe(SIGNALS.indigo.DEFAULT);
    expect(vars['--signal-500']).toBe(SIGNALS.indigo[500]);
  });
});

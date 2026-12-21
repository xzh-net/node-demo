// 色板唯一来源（D18，评审 Q4 裁定）：渲染端 CSS 变量与主进程窗口/视图底色都从本模块取——
// 单一来源防漂移（index.css 不再有静态色值表）；默认套必须等于历史 token 值（不回归）。

import { describe, expect, it } from 'vitest';
import { SIGNALS, SURFACES, cssVars } from './palette.ts';
import { sanitizeSettings } from './settings.ts';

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

  it('七套表面色与七套强调色互不相同（整套签名判重，选择有实义）', () => {
    // 注：vscode 与 windows 亮底同取 #F3F3F3（大厂取色事实），区分度在暗色侧 → 按整套五键判重
    const surfaceSignatures = Object.values(SURFACES).map(tokens =>
      Object.values(tokens).join('|'),
    );
    expect(new Set(surfaceSignatures).size).toBe(7);
    const signals = Object.values(SIGNALS).map(tokens => tokens.DEFAULT);
    expect(new Set(signals).size).toBe(7);
  });

  it('大厂色板关键值锁定（spec 色值表为权威）', () => {
    expect(SURFACES.vscode).toEqual({
      mist: '#F3F3F3',
      graphite: '#333333',
      graphite700: '#2D2D30',
      graphite800: '#252526',
      graphite900: '#1E1E1E',
    });
    expect(SURFACES.github.mist).toBe('#F6F8FA');
    expect(SURFACES.github.graphite900).toBe('#010409');
    expect(SURFACES.notion.graphite).toBe('#37352F');
    expect(SURFACES.notion.graphite900).toBe('#191919');
    expect(SURFACES.windows.graphite900).toBe('#202020');
    expect(SURFACES.windows.graphite).toBe('#1F1F1F');
    expect(SIGNALS.ant.DEFAULT).toBe('#1677FF');
    expect(SIGNALS.ant[700]).toBe('#003EB8');
    expect(SIGNALS.google.DEFAULT).toBe('#4285F4');
    expect(SIGNALS.douyin.DEFAULT).toBe('#FE2C55');
    expect(SIGNALS.wechat.DEFAULT).toBe('#07C160');
  });

  it('cssVars 产出全部 CSS 变量且与表同源（hex 供主进程/e2e，rgb 通道供 Tailwind alpha）', () => {
    const vars = cssVars('neutral', 'indigo');
    expect(Object.keys(vars)).toHaveLength(24); // 12 hex + 12 rgb 通道
    expect(vars['--mist']).toBe(SURFACES.neutral.mist);
    expect(vars['--graphite-900']).toBe(SURFACES.neutral.graphite900);
    expect(vars['--signal']).toBe(SIGNALS.indigo.DEFAULT);
    expect(vars['--signal-500']).toBe(SIGNALS.indigo[500]);
    // rgb 通道（Tailwind `rgb(var(--x-rgb) / <alpha-value>)` 透明度修饰的原料）
    expect(vars['--mist-rgb']).toBe('245 245 246'); // neutral mist #F5F5F6
    expect(vars['--signal-400-rgb']).toBe('129 140 248'); // indigo 400 #818CF8
    expect(vars['--graphite-900-rgb']).toBe('27 27 30'); // neutral #1B1B1E
  });

  it('旧值经 sanitize 原样通过（枚举只增不改，零迁移）', () => {
    const result = sanitizeSettings({
      appearance: { palette: 'sand', accent: 'rose' },
    }).appearance;
    expect(result.palette).toBe('sand');
    expect(result.accent).toBe('rose');
  });
});

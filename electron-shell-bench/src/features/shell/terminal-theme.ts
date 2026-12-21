// 终端配色（按主题 + 整机调色板适配）：xterm 需要 hex，从色板唯一来源 shared/palette.ts 读。
// 深色底 = 所选调色板的机身色（终审 Important#3：随 palette 跟随，不锁死 graphite）；
// 浅色 = 该调色板 mist 底 + 机身深字（对比度有单测下限）。
// resolveDark 语义与 App 的 <html class="dark"> 一致：dark/light 直取，system/未设置跟随系统。

import type { ITheme } from '@xterm/xterm';
import type { Palette } from '../../../shared/settings.ts';
import { SURFACES } from '../../../shared/palette.ts';

// xterm 只吃 hex（var() 无效）——色值一律经 SURFACES（D18 唯一来源）
// 深色前景 = tailwind 默认 slate-200（xterm 只吃 hex，config 未收录该默认色，保留字面量）
const DARK_FOREGROUND = '#E2E8F0';

export interface TerminalPalette {
  /** xterm 主题（背景/前景/光标） */
  xterm: ITheme;
  /** 容器底色类：与 xterm 背景同源，p-1 间隙不露异色 */
  containerClass: string;
}

/** 主题 → 是否深色（与 App.tsx 的 html class 切换同语义）。 */
export function resolveDark(theme: string | undefined, prefersDark: boolean): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return prefersDark; // system / 未设置 → 跟随系统
}

/** 终端配色（keep-alive 实例随主题/调色板热切换：term.options.theme = palette.xterm）。 */
export function terminalPalette(dark: boolean, surfacePalette: Palette = 'graphite'): TerminalPalette {
  const surface = SURFACES[surfacePalette];
  return dark
    ? {
        xterm: {
          background: surface.graphite,
          foreground: DARK_FOREGROUND,
          cursor: DARK_FOREGROUND,
        },
        containerClass: 'bg-graphite',
      }
    : {
        xterm: {
          background: surface.mist,
          foreground: surface.graphite,
          cursor: surface.graphite,
        },
        containerClass: 'bg-mist border border-slate-200 dark:border-transparent',
      };
}

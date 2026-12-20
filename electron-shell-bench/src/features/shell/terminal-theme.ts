// 终端配色（按主题适配）：xterm 需要 hex，从 tailwind config 单一来源读，不散落硬编码。
// 深色沿用机身 graphite（D12 现状不回归）；浅色换雾白 mist 底 + 机身深字（对比度有单测下限）。
// resolveDark 语义与 App 的 <html class="dark"> 一致：dark/light 直取，system/未设置跟随系统。

import type { ITheme } from '@xterm/xterm';
import tailwindConfig from '../../../tailwind.config.ts';

const colors = (tailwindConfig.theme?.extend?.colors ?? {}) as Record<string, unknown>;
const graphite = (colors.graphite as { DEFAULT: string }).DEFAULT;
const mist = colors.mist as string;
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

/** 终端配色（keep-alive 实例随主题热切换：term.options.theme = palette.xterm）。 */
export function terminalPalette(dark: boolean): TerminalPalette {
  return dark
    ? {
        xterm: { background: graphite, foreground: DARK_FOREGROUND, cursor: DARK_FOREGROUND },
        containerClass: 'bg-graphite',
      }
    : {
        xterm: { background: mist, foreground: graphite, cursor: graphite },
        containerClass: 'bg-mist border border-slate-200 dark:border-transparent',
      };
}

// 色板唯一来源（D18，评审 Q4 裁定）：渲染端 CSS 变量（App useLayoutEffect 写 :root）
// 与主进程窗口/视图底色（createShell resolvedBg）都从本模块取——单一来源防漂移，
// index.css 无静态色值表。三套表面色保持"仪表台"调性；强调色沿 signal 明度曲线派生。

import type { Accent, Palette } from './settings.ts';

/** 表面色（palette）：mist 底 + 机身 graphite 四阶——亮暗模式经 token 选择区分（架构同历史） */
export interface SurfaceTokens {
  mist: string;
  graphite: string;
  graphite700: string;
  graphite800: string;
  graphite900: string;
}

/** 强调色（accent）：signal 色阶七键，与 tailwind.config 的 signal 段一一对应 */
export interface SignalTokens {
  DEFAULT: string;
  50: string;
  100: string;
  400: string;
  500: string;
  600: string;
  700: string;
}

export const SURFACES: Record<Palette, SurfaceTokens> = {
  // 石墨蓝（默认，= 历史 token 值）
  graphite: {
    mist: '#F4F6F9',
    graphite: '#1E2A38',
    graphite700: '#2A3949',
    graphite800: '#1B2634',
    graphite900: '#141D27',
  },
  // 中性灰（去蓝调的中性深灰）
  neutral: {
    mist: '#F5F5F6',
    graphite: '#2B2B2E',
    graphite700: '#3A3A3E',
    graphite800: '#26262A',
    graphite900: '#1B1B1E',
  },
  // 暖沙（暖米底 + 暖褐机身）
  sand: {
    mist: '#F7F4EE',
    graphite: '#3A3327',
    graphite700: '#4A4234',
    graphite800: '#332D23',
    graphite900: '#262119',
  },
};

export const SIGNALS: Record<Accent, SignalTokens> = {
  // 信号青（默认，= 历史 token 值）
  signal: {
    DEFAULT: '#0D9488',
    50: '#F0FDFA',
    100: '#CCFBF1',
    400: '#2DD4BF',
    500: '#14B8A6',
    600: '#0D9488',
    700: '#0F766E',
  },
  indigo: {
    DEFAULT: '#4F46E5',
    50: '#EEF2FF',
    100: '#E0E7FF',
    400: '#818CF8',
    500: '#6366F1',
    600: '#4F46E5',
    700: '#4338CA',
  },
  rose: {
    DEFAULT: '#E11D48',
    50: '#FFF1F2',
    100: '#FFE4E6',
    400: '#FB7185',
    500: '#F43F5E',
    600: '#E11D48',
    700: '#BE123C',
  },
};

/** 选定套 → :root CSS 变量表（App 在首绘前写入；键名与 tailwind.config 的 var() 引用一致）。 */
export function cssVars(palette: Palette, accent: Accent): Record<string, string> {
  const s = SURFACES[palette];
  const a = SIGNALS[accent];
  return {
    '--mist': s.mist,
    '--graphite': s.graphite,
    '--graphite-700': s.graphite700,
    '--graphite-800': s.graphite800,
    '--graphite-900': s.graphite900,
    '--signal': a.DEFAULT,
    '--signal-50': a[50],
    '--signal-100': a[100],
    '--signal-400': a[400],
    '--signal-500': a[500],
    '--signal-600': a[600],
    '--signal-700': a[700],
  };
}

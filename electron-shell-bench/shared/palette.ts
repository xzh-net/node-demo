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
  // VS Code（工作台亮/暗色官方值）
  vscode: {
    mist: '#F3F3F3',
    graphite: '#333333',
    graphite700: '#2D2D30',
    graphite800: '#252526',
    graphite900: '#1E1E1E',
  },
  // GitHub（canvas/fg 官方色）
  github: {
    mist: '#F6F8FA',
    graphite: '#0D1117',
    graphite700: '#21262D',
    graphite800: '#161B22',
    graphite900: '#010409',
  },
  // Notion（暖白页 + 暗色体系）
  notion: {
    mist: '#F7F7F5',
    graphite: '#37352F',
    graphite700: '#2F2F2F',
    graphite800: '#202020',
    graphite900: '#191919',
  },
  // Windows 11（mica 亮/暗色）
  windows: {
    mist: '#F3F3F3',
    graphite: '#1F1F1F',
    graphite700: '#3A3A3A',
    graphite800: '#2B2B2B',
    graphite900: '#202020',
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
  // Ant 蓝（Ant Design 官方蓝阶）
  ant: {
    DEFAULT: '#1677FF',
    50: '#E6F4FF',
    100: '#BAE0FF',
    400: '#4096FF',
    500: '#1677FF',
    600: '#0958D9',
    700: '#003EB8',
  },
  // 字节红（抖音品牌红派生色阶）
  douyin: {
    DEFAULT: '#FE2C55',
    50: '#FFF5F7',
    100: '#FFDCE3',
    400: '#FF5C77',
    500: '#FE2C55',
    600: '#E02449',
    700: '#C21E3F',
  },
  // Google 蓝（官方色阶）
  google: {
    DEFAULT: '#4285F4',
    50: '#E8F0FE',
    100: '#D2E3FC',
    400: '#669DF6',
    500: '#4285F4',
    600: '#1A73E8',
    700: '#174EA6',
  },
  // 微信绿（品牌绿派生色阶）
  wechat: {
    DEFAULT: '#07C160',
    50: '#ECFDF3',
    100: '#D0F5DF',
    400: '#38D47A',
    500: '#07C160',
    600: '#06AD56',
    700: '#059448',
  },
};

/** hex → rgb 通道串（'#F4F6F9' → '244 246 249'）——Tailwind `rgb(var(--x-rgb) / <alpha-value>)`
 *  形态的原料：裸 var() 无法承载 /15 等透明度修饰（终审 Critical#1），通道形态是官方模式。 */
function channels(hex: string): string {
  const digits = hex.replace('#', '');
  return [0, 2, 4]
    .map(index => parseInt(digits.slice(index, index + 2), 16))
    .join(' ');
}

/** 选定套 → :root CSS 变量表（App 在首绘前写入）。
 *  每个 token 同时产出 hex（主进程/终端/e2e 断言用）与 rgb 通道（Tailwind 用）两种变量。 */
export function cssVars(palette: Palette, accent: Accent): Record<string, string> {
  const s = SURFACES[palette];
  const a = SIGNALS[accent];
  const vars: Record<string, string> = {};
  const put = (name: string, hex: string): void => {
    vars[name] = hex;
    vars[`${name}-rgb`] = channels(hex);
  };
  put('--mist', s.mist);
  put('--graphite', s.graphite);
  put('--graphite-700', s.graphite700);
  put('--graphite-800', s.graphite800);
  put('--graphite-900', s.graphite900);
  put('--signal', a.DEFAULT);
  put('--signal-50', a[50]);
  put('--signal-100', a[100]);
  put('--signal-400', a[400]);
  put('--signal-500', a[500]);
  put('--signal-600', a[600]);
  put('--signal-700', a[700]);
  return vars;
}

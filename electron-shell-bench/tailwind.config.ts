import type { Config } from 'tailwindcss';

// ── 设计 token（设计文档外的视觉系统，方案 A）──
// 调性：仪表台（instrument panel）——石墨蓝机身 + 信号青主色 + 琥珀读数。
// 所有颜色/阴影/字体从这里派生，组件禁止散落硬编码色值。
const config: Config = {
  darkMode: 'class',
  content: ['./src/index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // 机身：带蓝调的深灰（比纯 slate 更有"设备感"）——
        // 色值唯一来源 = shared/palette.ts（D18），此处映射 CSS 变量；
        // alpha 修饰（/15、/40 等）走 rgb 通道形态——裸 var() 会丢透明度（终审 Critical#1）
        graphite: {
          DEFAULT: 'rgb(var(--graphite-rgb) / <alpha-value>)',
          700: 'rgb(var(--graphite-700-rgb) / <alpha-value>)',
          800: 'rgb(var(--graphite-800-rgb) / <alpha-value>)',
          900: 'rgb(var(--graphite-900-rgb) / <alpha-value>)',
        },
        // 浅色底：冷调雾白（非纯白，让白卡片浮起来）
        mist: 'rgb(var(--mist-rgb) / <alpha-value>)',
        // 主色：信号青（校准/测量仪器的指示色）
        signal: {
          DEFAULT: 'rgb(var(--signal-rgb) / <alpha-value>)',
          50: 'rgb(var(--signal-50-rgb) / <alpha-value>)',
          100: 'rgb(var(--signal-100-rgb) / <alpha-value>)',
          400: 'rgb(var(--signal-400-rgb) / <alpha-value>)',
          500: 'rgb(var(--signal-500-rgb) / <alpha-value>)',
          600: 'rgb(var(--signal-600-rgb) / <alpha-value>)',
          700: 'rgb(var(--signal-700-rgb) / <alpha-value>)',
        },
        // 读数色：仪表琥珀（数值高亮专用；不随 accent 变，无 alpha 修饰使用 → 保持 hex）
        readout: '#F59E0B',
      },
      fontFamily: {
        // 界面字体（D18）：唯一入口 = --ui-font（:root 默认栈，settings.uiFont 内联覆盖）
        sans: ['var(--ui-font)'],
        mono: ['Cascadia Code', 'Consolas', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(30, 42, 56, 0.06), 0 6px 16px rgba(30, 42, 56, 0.05)',
        'card-dark': '0 1px 2px rgba(0, 0, 0, 0.35), 0 6px 16px rgba(0, 0, 0, 0.25)',
        pop: '0 4px 12px rgba(30, 42, 56, 0.12), 0 12px 32px rgba(30, 42, 56, 0.10)',
        // 弹框级抬升（快速访问卡片）：1px 描边环 + 大范围投影，亮暗两季通用
        lifted: '0 0 0 1px rgba(30, 42, 56, 0.10), 0 24px 56px rgba(20, 29, 39, 0.45)',
      },
      keyframes: {
        'scale-in': {
          '0%': { opacity: '0', transform: 'translateY(4px) scale(0.98)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
      },
      animation: {
        'scale-in': 'scale-in 200ms cubic-bezier(0.2, 0, 0, 1)',
      },
      letterSpacing: {
        eyebrow: '0.14em',
      },
    },
  },
  plugins: [],
};

export default config;

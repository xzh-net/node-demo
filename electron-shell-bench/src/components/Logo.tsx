// Logo：与 assets/icon.png（scripts/generate-icon.mjs 程序化生成）同一套图形语言——
// 圆角方章 + 石墨蓝→信号青对角渐变 + 双白色窗格条（上短=标签栏，下长=内容区）。
// SVG 版用于渲染端（任意尺寸清晰、可随主题着色描边），PNG 版用于任务栏/安装包/托盘。

interface LogoProps {
  size?: number;
  className?: string;
}

export function Logo({ size = 20, className }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      className={className}
      role="img"
      aria-label="ShellBench 标志"
    >
      <defs>
        <linearGradient id="shellbench-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#263A52" />
          <stop offset="1" stopColor="#0D9488" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="256" height="256" rx="56" fill="url(#shellbench-mark)" />
      <rect x="56" y="74" width="92" height="30" rx="6" fill="#FFFFFF" />
      <rect x="56" y="124" width="144" height="30" rx="6" fill="#FFFFFF" />
    </svg>
  );
}

export default Logo;

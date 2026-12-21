// 设置（AppSettings）：分区 schema + sanitize（信任边界）。
// 策略是"净化即迁移"（形状层面）——不维护版本化 migration 框架：
// 未知字段丢弃、越界回落、坏枚举回默认、形状级遗留值在 coerce 过程中顺手改写。
// **值级**遗留改写（如旧出厂默认 example.com）不走 sanitize：由 parseSettingsFile
// 按文件 version 一次性触发（v2 起）——sanitize 恒不改写用户显式设置的值。

import { asEnum, asBool, asNonEmptyString, clampNumber } from './coerce.ts';
import { isReservedShortcut } from './shortcuts.ts';

// v1：初始 schema；v2：example.com 遗留值迁移改为按文件版本触发的一次性迁移
export const SETTINGS_VERSION = 2 as const;

const THEMES = ['light', 'dark', 'system'] as const;
const CLOSE_BEHAVIORS = ['exit', 'tray'] as const;
// D18 接线批次：调色板/强调色枚举（值域锁定 UI 色板按钮与 CSS 变量表两处）；
// D19 色板扩展：+4 大厂原色（枚举只增不改，旧值零迁移，spec 色值表为权威）
const PALETTES = ['graphite', 'neutral', 'sand', 'vscode', 'github', 'notion', 'windows'] as const;
const ACCENTS = ['signal', 'indigo', 'rose', 'ant', 'douyin', 'google', 'wechat'] as const;

export type Theme = (typeof THEMES)[number];
export type CloseBehavior = (typeof CLOSE_BEHAVIORS)[number];
export type Palette = (typeof PALETTES)[number];
export type Accent = (typeof ACCENTS)[number];

/** 界面缩放夹紧范围（%）——菜单 zoom 与设置步进器同源（D18 单一事实源） */
export const ZOOM_MIN = 50;
export const ZOOM_MAX = 200;
export const ZOOM_STEP = 10;

export interface AppSettings {
  version: typeof SETTINGS_VERSION;
  appearance: {
    theme: Theme;
    /** 整机表面色（D18，CSS 变量 data-palette 驱动） */
    palette: Palette;
    /** 主色色阶（D18，CSS 变量 data-accent 驱动） */
    accent: Accent;
    /** 界面缩放百分比（D18，驱动 shell 窗口 zoomFactor） */
    zoom: number;
    /** 界面字体族（'' = 系统默认，CSS 变量 --ui-font） */
    uiFont: string;
  };
  window: {
    closeBehavior: CloseBehavior;
  };
  update: {
    /** 启动时自动检查更新（仍受 updateFeed 约束，无 feed 恒 disabled） */
    autoCheck: boolean;
  };
  browser: {
    /** 新标签页默认地址（仅 http/https） */
    homepage: string;
    /** 标签数量上限（tab-registry 强制执行） */
    maxTabs: number;
    /** 退出时保存 web 标签、启动时恢复（D18，session.json） */
    restoreTabs: boolean;
  };
  terminal: {
    /** 终端字号 px（D18，驱动 xterm fontSize） */
    fontSize: number;
    /** 终端字体族（'' = 内置等宽栈） */
    fontFamily: string;
    /** 启动 shell（'' = 自动：ComSpec / 平台回退） */
    shell: string;
  };
  shortcuts: {
    /** 新建标签页快捷键（渲染端本地处理） */
    newTab: string;
  };
}

/** 补丁刻意只深一层：业务只能按分区浅合并，编译器会拒绝合并不了的深补丁。 */
export type SettingsPatch = {
  version?: typeof SETTINGS_VERSION;
  appearance?: Partial<AppSettings['appearance']>;
  window?: Partial<AppSettings['window']>;
  update?: Partial<AppSettings['update']>;
  browser?: Partial<AppSettings['browser']>;
  terminal?: Partial<AppSettings['terminal']>;
  shortcuts?: Partial<AppSettings['shortcuts']>;
};

export const DEFAULT_SETTINGS: AppSettings = {
  version: SETTINGS_VERSION,
  appearance: { theme: 'system', palette: 'graphite', accent: 'signal', zoom: 100, uiFont: '' },
  window: { closeBehavior: 'exit' },
  update: { autoCheck: true },
  browser: { homepage: '', maxTabs: 12, restoreTabs: false }, // 空 = 空白新标签页（D13，不预载示例站）
  terminal: { fontSize: 13, fontFamily: '', shell: '' },
  shortcuts: { newTab: 'Ctrl+T' },
};

/** 设置页分类标识（壳标准件，D9 maru 式六分类；业务经 createShell 的 settingsSections 追加）。
 *  注意：这是**导航分类**，与设置数据分区（appearance/window/update/browser/shortcuts）解耦。 */
export type SettingsSectionId =
  | 'appearance'
  | 'editor'
  | 'terminal'
  | 'application'
  | 'data'
  | 'about';

export const SHELL_SECTIONS: ReadonlyArray<{ id: SettingsSectionId; label: string }> = [
  { id: 'appearance', label: '外观' },
  { id: 'editor', label: '编辑器' },
  { id: 'terminal', label: '终端' },
  { id: 'application', label: '应用' },
  { id: 'data', label: '数据与存储' },
  { id: 'about', label: '关于' },
];

/** 固定 chrome 行高与两行总高（标题栏/标签栏）——
 *  渲染端行高与主进程 WebContentsView 的 y 偏移都以它为准（单位 px）；
 *  web 标签激活时地址栏行另加一行（top = 本值 + ROW_HEIGHT，见 tab-host，D12）。 */
export const ROW_HEIGHT = 36;
export const CHROME_HEIGHT = ROW_HEIGHT * 2;

/** 左侧竖栏宽度——三处必须同步改：主进程 WebContentsView 的 x 让位
 * （view-bounds）、渲染端 Rail 组件、标题栏 logo 槽（对齐契约：上下连成一条竖轨）。 */
export const RAIL_WIDTH = 60;

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** 首页地址净化：空串 = 空白新标签页（D13）；非空只认 http/https，非法一律回落。 */
function asHomepage(input: unknown, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  if (input.trim() === '') return '';
  try {
    const url = new URL(input.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return fallback;
    return url.toString();
  } catch {
    return fallback;
  }
}

/**
 * 任意输入 → 合法 AppSettings。
 * @param input 来自磁盘或 IPC 的不可信数据
 * @param base 回落基准（默认 DEFAULT_SETTINGS）
 */
export function sanitizeSettings(input: unknown, base: AppSettings = DEFAULT_SETTINGS): AppSettings {
  const root = asRecord(input);
  const appearance = asRecord(root.appearance);
  const windowSection = asRecord(root.window);
  const updateSection = asRecord(root.update);
  const browserSection = asRecord(root.browser);
  const terminalSection = asRecord(root.terminal);
  const shortcutSection = asRecord(root.shortcuts);

  // 遗留值迁移：早期草稿用过 auto / quit，这里顺手改写为现行枚举。
  const themeRaw = appearance.theme === 'auto' ? 'system' : appearance.theme;
  const closeRaw = windowSection.closeBehavior === 'quit' ? 'exit' : windowSection.closeBehavior;
  const newTab = asNonEmptyString(shortcutSection.newTab, base.shortcuts.newTab).slice(0, 32);
  // 字符串字段：合法 string 透传（空串是语义值"自动/系统默认"），类型错误回落基准
  const uiFont = typeof appearance.uiFont === 'string' ? appearance.uiFont : base.appearance.uiFont;
  const termFontFamily =
    typeof terminalSection.fontFamily === 'string' ? terminalSection.fontFamily : base.terminal.fontFamily;
  const termShell = typeof terminalSection.shell === 'string' ? terminalSection.shell : base.terminal.shell;

  return {
    version: SETTINGS_VERSION,
    appearance: {
      theme: asEnum(themeRaw, THEMES, base.appearance.theme),
      palette: asEnum(appearance.palette, PALETTES, base.appearance.palette),
      accent: asEnum(appearance.accent, ACCENTS, base.appearance.accent),
      zoom: clampNumber(appearance.zoom, ZOOM_MIN, ZOOM_MAX, base.appearance.zoom),
      uiFont,
    },
    window: {
      closeBehavior: asEnum(closeRaw, CLOSE_BEHAVIORS, base.window.closeBehavior),
    },
    update: {
      autoCheck: asBool(updateSection.autoCheck, base.update.autoCheck),
    },
    browser: {
      homepage: asHomepage(browserSection.homepage, base.browser.homepage),
      maxTabs: clampNumber(browserSection.maxTabs, 1, 30, base.browser.maxTabs),
      restoreTabs: asBool(browserSection.restoreTabs, base.browser.restoreTabs),
    },
    terminal: {
      fontSize: clampNumber(terminalSection.fontSize, 8, 32, base.terminal.fontSize),
      fontFamily: termFontFamily,
      shell: termShell,
    },
    shortcuts: {
      // 兜底：即使绕过 UI 直接改磁盘/IPC，保留键也回落默认（UI 录制时已先行拒绝）
      newTab: isReservedShortcut(newTab) ? base.shortcuts.newTab : newTab,
    },
  };
}

/** 把补丁按分区浅合并到基准上（只合并补丁里出现的分区；合并结果仍过 sanitize）。 */
export function mergeSettingsPatch(base: AppSettings, patch: SettingsPatch): AppSettings {
  return {
    version: SETTINGS_VERSION,
    appearance: { ...base.appearance, ...(patch.appearance ?? {}) },
    window: { ...base.window, ...(patch.window ?? {}) },
    update: { ...base.update, ...(patch.update ?? {}) },
    browser: { ...base.browser, ...(patch.browser ?? {}) },
    terminal: { ...base.terminal, ...(patch.terminal ?? {}) },
    shortcuts: { ...base.shortcuts, ...(patch.shortcuts ?? {}) },
  };
}

/**
 * 读盘解析：净化 + **一次性遗留值迁移**（按文件 version 触发）。
 * - sanitize 只做形状净化，永不改写用户显式设置的值（评审：迁移不能每次 sanitize 都跑）
 * - 文件 version < SETTINGS_VERSION → 跑 migrateLegacySettings（旧出厂默认 → 空白）
 * - 降级场景（文件版本高于当前）不迁移；缺 version 字段的更老文件按旧版处理
 */
export function parseSettingsFile(text: string): AppSettings {
  const raw = asRecord(JSON.parse(text));
  const fileVersion = typeof raw.version === 'number' ? raw.version : 0;
  const sanitized = sanitizeSettings(raw);
  if (fileVersion >= SETTINGS_VERSION) return sanitized;
  return migrateLegacySettings(sanitized);
}

/** v1→v2：旧出厂默认 example.com → 空白新标签页（一次性；此后显式设置保留）。 */
function migrateLegacySettings(settings: AppSettings): AppSettings {
  // sanitize 已把无尾斜杠形式归一为带斜杠（URL.toString()），这里只需单分支
  if (settings.browser.homepage === 'https://example.com/') {
    return { ...settings, browser: { ...settings.browser, homepage: '' } };
  }
  return settings;
}

// 设置搜索 catalog（手工维护）：
// 把"分类内的单个控件"拍平成可检索条目——搜索词能命中具体设置项，
// 而不只命中分类名。新增控件时必须在此登记（开发规范.md 约定）。
// section = 导航分类 id（D9 起与设置数据分区解耦：window/update/browser/shortcuts
// 的字段都归入 application 分类）。

export interface CatalogEntry {
  section: string;
  label: string;
  keywords: string[];
}

export const SETTINGS_CATALOG: readonly CatalogEntry[] = [
  // 外观
  { section: 'appearance', label: '主题', keywords: ['theme', '主题', '深色', '浅色', '外观', '颜色'] },
  { section: 'appearance', label: '主题调色板', keywords: ['palette', '调色板', '表面色', '配色'] },
  { section: 'appearance', label: '强调色', keywords: ['accent', '强调色', '主题色', '高亮色'] },
  { section: 'appearance', label: '语言', keywords: ['language', '语言', '中文', '日本語', 'english', 'i18n'] },
  { section: 'appearance', label: '界面缩放', keywords: ['zoom', '缩放', '放大', '界面', 'dpi'] },
  { section: 'appearance', label: '界面字体', keywords: ['font', '字体', 'ui字体', '界面'] },
  // 编辑器（占位字段）
  { section: 'editor', label: '编辑器字体', keywords: ['font', '字体', '编辑器', 'fontfamily'] },
  { section: 'editor', label: '编辑器字号', keywords: ['size', '字号', '编辑器', 'px'] },
  { section: 'editor', label: '保存时格式化', keywords: ['format', '格式化', '保存', 'formatter'] },
  { section: 'editor', label: '行内 blame', keywords: ['blame', '注释', '作者', 'git'] },
  // 终端（占位字段）
  { section: 'terminal', label: '终端字体', keywords: ['font', '字体', '终端', 'shell字体'] },
  { section: 'terminal', label: '终端字号', keywords: ['size', '字号', '终端', 'px'] },
  { section: 'terminal', label: '默认 shell', keywords: ['shell', '终端', 'powershell', 'zsh', 'bash'] },
  // 应用（原 窗口/更新/浏览器/快捷键 分区字段全部并入）
  { section: 'application', label: '关闭行为', keywords: ['close', '关闭', '托盘', '退出', '最小化'] },
  { section: 'application', label: '自动检查更新', keywords: ['update', '更新', '自动', '版本'] },
  { section: 'application', label: '新标签页地址', keywords: ['homepage', '首页', '主页', '地址', 'url'] },
  { section: 'application', label: '标签数量上限', keywords: ['max', '上限', '标签', '数量', 'tab'] },
  { section: 'application', label: '新建标签页快捷键', keywords: ['shortcut', '快捷键', '键位', 'ctrl'] },
  { section: 'application', label: '搜索引擎', keywords: ['search', '搜索', '引擎', 'bing', 'google'] },
  // 数据与存储（占位字段）
  { section: 'data', label: '恢复上次标签', keywords: ['restore', '恢复', '启动', '标签', '会话'] },
  { section: 'data', label: '数据文件夹', keywords: ['folder', '目录', '数据', '存储', 'path'] },
  { section: 'data', label: '重置设置', keywords: ['reset', '重置', '默认', '恢复'] },
  // 关于
  { section: 'about', label: '版本', keywords: ['version', '版本', '关于', 'about'] },
  { section: 'about', label: '检查更新', keywords: ['update', '更新', '检查', '新版本'] },
];

/** 空查询 → 全部；命中 label 或任一关键词（不区分大小写）。 */
export function searchCatalog(query: string): CatalogEntry[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...SETTINGS_CATALOG];
  return SETTINGS_CATALOG.filter(
    entry =>
      entry.label.toLowerCase().includes(normalized) ||
      entry.keywords.some(keyword => keyword.toLowerCase().includes(normalized)),
  );
}

/** 查询命中的分区 id 集合（用于过滤侧栏与面板）。 */
export function sectionsMatching(query: string): Set<string> | null {
  if (!query.trim()) return null;
  return new Set(searchCatalog(query).map(entry => entry.section));
}

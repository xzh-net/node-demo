// 设置搜索 catalog（-g 模式思想，手工维护）：
// 把"分类内的单个控件"拍平成可检索条目——搜索词能命中具体设置项，
// 而不只命中分类名。新增控件时必须在此登记（DEVELOPMENT.md 约定）。

export interface CatalogEntry {
  section: string;
  label: string;
  keywords: string[];
}

export const SETTINGS_CATALOG: readonly CatalogEntry[] = [
  { section: 'appearance', label: '主题', keywords: ['theme', '主题', '深色', '浅色', '外观', '颜色'] },
  { section: 'window', label: '关闭行为', keywords: ['close', '关闭', '托盘', '退出', '最小化'] },
  { section: 'update', label: '自动检查更新', keywords: ['update', '更新', '自动', '版本'] },
  { section: 'browser', label: '新标签页地址', keywords: ['homepage', '首页', '主页', '地址', 'url'] },
  { section: 'browser', label: '标签数量上限', keywords: ['max', '上限', '标签', '数量', 'tab'] },
  { section: 'shortcuts', label: '新建标签页快捷键', keywords: ['shortcut', '快捷键', '键位', 'ctrl'] },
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

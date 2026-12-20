// 标签表面契约（决议 D1 混合模型）：
// - kind 'web'：拥有独立 WebContentsView（外部站点，不可信，无 bridge）
// - kind 'feature'：宿主渲染器里的 React 路由页（可信入口文档内）
// - kind 'terminal'：宿主渲染器 xterm 视图 + 主进程 node-pty（D12，无 WebContentsView）
// payload 按 kind 互斥：feature 才有 route，web 才有 url/导航状态。

export type TabKind = 'feature' | 'web' | 'terminal';

export interface TabRecord {
  id: string;
  kind: TabKind;
  title: string;
  /** feature 页对应的 hash 路由（#/、#/settings） */
  route?: string;
  /** web 页当前地址 */
  url?: string;
  closeable: boolean;
  loading?: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
}

export interface TabsSnapshot {
  tabs: TabRecord[];
  activeId: string | null;
  /** 单调递增，渲染端据此丢弃过期快照 */
  revision: number;
}

export function isTabKind(value: unknown): value is TabKind {
  return value === 'feature' || value === 'web' || value === 'terminal';
}

export function isTabRecord(value: unknown): value is TabRecord {
  if (value === null || typeof value !== 'object') return false;
  const record = value as Partial<TabRecord>;
  return (
    typeof record.id === 'string' &&
    isTabKind(record.kind) &&
    typeof record.title === 'string' &&
    typeof record.closeable === 'boolean'
  );
}

export function isTabsSnapshot(value: unknown): value is TabsSnapshot {
  if (value === null || typeof value !== 'object') return false;
  const snapshot = value as Partial<TabsSnapshot>;
  return (
    Array.isArray(snapshot.tabs) &&
    snapshot.tabs.every(isTabRecord) &&
    (typeof snapshot.activeId === 'string' || snapshot.activeId === null) &&
    typeof snapshot.revision === 'number'
  );
}

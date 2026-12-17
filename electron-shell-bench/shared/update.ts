// 更新器状态机的状态联合（决议 D4：无 feed 恒 disabled，不发任何网络请求）。
// 状态流转由主进程 updater.ts 驱动，经 update:status-changed 推给渲染端。
// （瘦身记录：isUpdateStatus 守卫已删除——零调用 YAGNI；消费方出现时按 tab.ts 风格补回。）

export type UpdateStatus =
  | { state: 'disabled' }
  | { state: 'checking' }
  | { state: 'available'; version: string; notes?: string }
  | { state: 'not-available' }
  | { state: 'downloading'; percent: number; version?: string }
  | { state: 'downloaded'; version: string }
  | { state: 'error'; message: string };


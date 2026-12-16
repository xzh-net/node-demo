// 更新器状态机的状态联合（决议 D4：无 feed 恒 disabled，不发任何网络请求）。
// 状态流转由主进程 updater.ts 驱动，经 update:status-changed 推给渲染端。

export type UpdateStatus =
  | { state: 'disabled' }
  | { state: 'checking' }
  | { state: 'available'; version: string; notes?: string }
  | { state: 'not-available' }
  | { state: 'downloading'; percent: number; version?: string }
  | { state: 'downloaded'; version: string }
  | { state: 'error'; message: string };

export function isUpdateStatus(value: unknown): value is UpdateStatus {
  if (value === null || typeof value !== 'object') return false;
  const state = (value as { state?: unknown }).state;
  return (
    state === 'disabled' ||
    state === 'checking' ||
    state === 'available' ||
    state === 'not-available' ||
    state === 'downloading' ||
    state === 'downloaded' ||
    state === 'error'
  );
}

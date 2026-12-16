// 更新器（决议 D4）：完整状态机 + 无 feed 恒 disabled。
// - feed 经 createShell({ updateFeed }) 注入；未配置时不 require electron-updater、
//   不发任何网络请求（状态恒 disabled）
// - 状态流转走纯函数 reduceUpdateEvent（单测覆盖），本类只做 electron-updater 接线
// - 仅打包后的真实环境才允许检查（dev 恒 disabled，避免开发期弹更新）

import { app } from 'electron';
import { createRequire } from 'node:module';
import type { UpdateStatus } from '../../shared/update.ts';
import { toScrubbedMessage } from '../../shared/to-message.ts';
import { defineHandler } from './ipc/define-handler.ts';
import { logError, logInfo } from './logging.ts';

/** 状态机事件（纯数据，可单测）。 */
export type UpdateEvent =
  | { type: 'check' }
  | { type: 'available'; version: string; notes?: string }
  | { type: 'not-available' }
  | { type: 'progress'; percent: number; version?: string }
  | { type: 'downloaded'; version: string }
  | { type: 'error'; message: string };

/** 当前状态 × 事件 → 新状态（唯一的状态转移表）。 */
export function reduceUpdateEvent(current: UpdateStatus, event: UpdateEvent): UpdateStatus {
  switch (event.type) {
    case 'check':
      return current.state === 'disabled' ? current : { state: 'checking' };
    case 'available':
      return { state: 'available', version: event.version, notes: event.notes };
    case 'not-available':
      return { state: 'not-available' };
    case 'progress':
      return { state: 'downloading', percent: event.percent, version: event.version };
    case 'downloaded':
      return { state: 'downloaded', version: event.version };
    case 'error':
      return { state: 'error', message: event.message };
  }
}

export interface UpdaterDeps {
  feed?: string;
  autoCheck: boolean;
  onChange(status: UpdateStatus): void;
}

export class Updater {
  private status: UpdateStatus = { state: 'disabled' };
  private readonly deps: UpdaterDeps;

  constructor(deps: UpdaterDeps) {
    this.deps = deps;
  }

  getStatus(): UpdateStatus {
    return this.status;
  }

  /** 启动接线：无 feed / 未打包 → 恒 disabled；否则懒加载 electron-updater。 */
  start(): void {
    const feedConfigured = Boolean(this.deps.feed);
    const packaged = app.isPackaged;
    if (!feedConfigured || !packaged) {
      this.status = { state: 'disabled' };
      this.deps.onChange(this.status);
      logInfo(
        'updater',
        `更新器未启用（feed=${feedConfigured ? '已配置' : '未配置'}，packaged=${packaged}）`,
      );
      return;
    }

    try {
      const require_ = createRequire(import.meta.url);
      const { autoUpdater } = require_('electron-updater') as {
        autoUpdater: {
          autoDownload: boolean;
          autoInstallOnAppQuit: boolean;
          checkForUpdates(): Promise<unknown>;
          quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
          on(event: string, listener: (...args: never[]) => void): void;
        };
      };

      autoUpdater.autoDownload = true;
      autoUpdater.autoInstallOnAppQuit = true;

      autoUpdater.on('update-available', ((info: { version: string; releaseNotes?: string }) => {
        this.apply({
          type: 'available',
          version: info.version,
          notes: typeof info.releaseNotes === 'string' ? info.releaseNotes : undefined,
        });
      }) as (...args: never[]) => void);
      autoUpdater.on('update-not-available', (() => {
        this.apply({ type: 'not-available' });
      }) as (...args: never[]) => void);
      autoUpdater.on('download-progress', ((info: { percent: number; version?: string }) => {
        this.apply({ type: 'progress', percent: Math.round(info.percent), version: info.version });
      }) as (...args: never[]) => void);
      autoUpdater.on('update-downloaded', ((info: { version: string }) => {
        this.apply({ type: 'downloaded', version: info.version });
      }) as (...args: never[]) => void);
      autoUpdater.on('error', ((error: unknown) => {
        this.apply({ type: 'error', message: toScrubbedMessage(error) });
      }) as (...args: never[]) => void);

      this.status = { state: 'not-available' };
      this.deps.onChange(this.status);

      if (this.deps.autoCheck) void this.check();
    } catch (error) {
      this.status = { state: 'error', message: toScrubbedMessage(error) };
      this.deps.onChange(this.status);
      logError('updater', error);
    }
  }

  async check(): Promise<UpdateStatus> {
    if (this.status.state === 'disabled') return this.status;
    this.apply({ type: 'check' });
    try {
      const require_ = createRequire(import.meta.url);
      const { autoUpdater } = require_('electron-updater') as {
        autoUpdater: { checkForUpdates(): Promise<unknown> };
      };
      await autoUpdater.checkForUpdates();
    } catch (error) {
      this.apply({ type: 'error', message: toScrubbedMessage(error) });
    }
    return this.status;
  }

  quitAndInstall(): void {
    if (this.status.state !== 'downloaded') {
      throw new Error('更新包尚未下载完成');
    }
    const require_ = createRequire(import.meta.url);
    const { autoUpdater } = require_('electron-updater') as {
      autoUpdater: { quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void };
    };
    autoUpdater.quitAndInstall(false, true);
  }

  private apply(event: UpdateEvent): void {
    const next = reduceUpdateEvent(this.status, event);
    if (next === this.status) return;
    this.status = next;
    this.deps.onChange(next);
  }
}

export function registerUpdateHandlers(updater: Updater): void {
  defineHandler('update:status', () => updater.getStatus());
  defineHandler('update:check', () => updater.check());
  defineHandler('update:quit-and-install', () => {
    updater.quitAndInstall();
    return { ok: true } as const;
  });
}

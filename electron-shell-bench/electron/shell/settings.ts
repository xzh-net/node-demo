// 设置存储（壳标准件）：
// - 读：任何历史磁盘状态经 sanitizeSettings 拉回合法形状（净化即迁移）
// - 写：writeChain 把所有写串行化（IPC 写与业务侧 patch 不会互相覆盖）
// - 落盘：一律走 atomicWriteFile（原子替换）
// - 启动：清扫上一次崩溃可能留下的 .tmp 残骸
// - 广播：写完由 createShell 推 settings:changed，渲染端只做镜像

import { app } from 'electron';
import { readdir, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  DEFAULT_SETTINGS,
  mergeSettingsPatch,
  parseSettingsFile,
  sanitizeSettings,
  SHELL_SECTIONS,
} from '../../shared/settings.ts';
import type { AppSettings, SettingsPatch } from '../../shared/settings.ts';
import type { SettingsPayload } from '../../shared/ipc-map.ts';
import { defineHandler } from './ipc/define-handler.ts';
import { atomicWriteFile } from './fs-safe.ts';
import { logError, logWarn } from './logging.ts';

const FILE_NAME = 'shellbench-settings.json';

export class SettingsStore {
  private readonly filePath: string;
  private data: AppSettings = DEFAULT_SETTINGS;
  private writeChain: Promise<void> = Promise.resolve();

  constructor() {
    this.filePath = join(app.getPath('userData'), FILE_NAME);
  }

  async load(): Promise<void> {
    await this.sweepStaleTempFiles().catch(() => undefined);
    try {
      const text = await readFile(this.filePath, 'utf8');
      this.data = parseSettingsFile(text); // 净化 + 按文件版本的一次性迁移（v2）
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        // 文件损坏/内容非法：回退默认值并记录（best-effort，不阻塞启动）
        logWarn('settings', `设置文件不可读，回退默认值：${String(error)}`);
        this.data = DEFAULT_SETTINGS;
      }
    }
  }

  get(): AppSettings {
    return this.data;
  }

  /** 应用补丁（分区浅合并 + sanitize）并排队落盘；返回合并后的快照。 */
  patch(patch: SettingsPatch): AppSettings {
    this.data = sanitizeSettings(mergeSettingsPatch(this.data, patch));
    const snapshot = this.data;
    this.writeChain = this.writeChain
      .then(() => atomicWriteFile(this.filePath, `${JSON.stringify(snapshot, null, 2)}\n`))
      .catch(error => {
        logError('settings', error);
      });
    return snapshot;
  }

  /** 重置为出厂默认并排队落盘（D18：只动设置文件，不碰标签/窗口状态）。 */
  reset(): AppSettings {
    this.data = DEFAULT_SETTINGS;
    const snapshot = this.data;
    this.writeChain = this.writeChain
      .then(() => atomicWriteFile(this.filePath, `${JSON.stringify(snapshot, null, 2)}\n`))
      .catch(error => {
        logError('settings', error);
      });
    return snapshot;
  }

  /** 等待所有排队写入完成（测试/退出前使用）。 */
  async drain(): Promise<void> {
    await this.writeChain;
  }

  private async sweepStaleTempFiles(): Promise<void> {
    const directory = dirname(this.filePath);
    const entries = await readdir(directory);
    await Promise.all(
      entries
        .filter(name => name.endsWith('.tmp') && name.includes('shellbench'))
        .map(name => rm(join(directory, name), { force: true })),
    );
  }
}

/** 注册 settings 域通道；写入后经 broadcast 推送整包载荷（设置 + 分区列表）。
 *  返回 commit：壳内直连入口（如菜单 zoom）复用同一「patch → onApplied → 广播」语义，
 *  保证设置页与菜单走单一事实源（D18）。 */
export function registerSettingsHandlers(
  store: SettingsStore,
  broadcast: (payload: SettingsPayload) => void,
  businessSections: ReadonlyArray<{ id: string; label: string }> = [],
  onApplied?: (settings: AppSettings) => void,
): { commit(patch: SettingsPatch): SettingsPayload } {
  const payload = (): SettingsPayload => ({
    settings: store.get(),
    sections: [...SHELL_SECTIONS, ...businessSections],
  });

  const commit = (patch: SettingsPatch): SettingsPayload => {
    store.patch(patch);
    onApplied?.(store.get());
    const next = payload();
    broadcast(next);
    return next;
  };

  defineHandler('settings:get', () => payload());

  defineHandler('settings:update', ([patch]) => {
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('设置补丁必须是对象');
    }
    return commit(patch);
  });

  // D18 重置：出厂默认 + 落盘 + 广播（语义只动设置文件，见设计文档 D18——原 spec §5.5 已并入）
  defineHandler('settings:reset', () => {
    store.reset();
    onApplied?.(store.get());
    const next = payload();
    broadcast(next);
    return next;
  });

  return { commit };
}

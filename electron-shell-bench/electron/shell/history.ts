// 浏览历史存取（D20）：内存态 HistoryStore + history.json 持久化。
// - 写策略：record/updateTitle 标脏 → debounce 500ms 异步原子写；
//   flushSync 同步落盘（关窗/退出冲刷——进程退出时序不等异步，D18 会话落盘同教训）
// - 净化语义与 shared/history.ts 单一来源（去重移头/上限100/白名单）

import { rmSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MAX_HISTORY, sanitizeHistory, type HistoryEntry } from '../../shared/history.ts';
import { logWarn } from './logging.ts';

const FILE_NAME = 'history.json';
const SAVE_DEBOUNCE_MS = 500;

export class HistoryStore {
  private entries: HistoryEntry[] = [];
  private timer: NodeJS.Timeout | null = null;
  private dirty = false;
  private readonly filePath: string;

  constructor(userDataDir: string) {
    this.filePath = join(userDataDir, FILE_NAME);
  }

  /** 启动读盘（缺文件/损坏 → 空历史，不抛）。 */
  async load(): Promise<void> {
    try {
      const text = await readFile(this.filePath, 'utf8');
      this.entries = sanitizeHistory(JSON.parse(text));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        logWarn('history', `历史文件不可读，按空处理：${String(error)}`);
      }
      this.entries = [];
    }
  }

  /** 记录访问（仅 http/https；去重移头、上限100、标脏防抖写）。 */
  record(url: string, title?: string): void {
    let normalized: string;
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      normalized = parsed.toString();
    } catch {
      return; // 非法 URL 忽略
    }
    const existing = this.entries.findIndex(entry => entry.url === normalized);
    const entry: HistoryEntry = {
      url: normalized,
      title: (title ?? (existing >= 0 ? this.entries[existing].title : '')) || '',
      visitedAt: Date.now(),
    };
    if (existing >= 0) this.entries.splice(existing, 1);
    this.entries.unshift(entry); // 最新在头部
    if (this.entries.length > MAX_HISTORY) this.entries.length = MAX_HISTORY;
    this.scheduleSave();
  }

  /** 标题就绪后补写（首访 did-navigate 时标题常未定）。 */
  updateTitle(url: string, title: string): void {
    if (!title) return;
    const entry = this.entries.find(item => item.url === url);
    if (!entry || entry.title === title) return;
    entry.title = title;
    this.scheduleSave();
  }

  list(limit: number): HistoryEntry[] {
    return this.entries.slice(0, Math.max(0, limit)).map(entry => ({ ...entry }));
  }

  /** 关窗/退出冲刷：清 timer + 同步落盘（仅脏时写）。 */
  flushSync(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.dirty) return;
    this.saveSync();
  }

  /** 清空历史（D20 用户截图项）：内存清零 + 删除文件；广播由通道调用方负责。 */
  clear(): void {
    this.entries = [];
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.dirty = false;
    rmSync(this.filePath, { force: true });
    rmSync(`${this.filePath}.tmp`, { force: true });
  }

  private scheduleSave(): void {
    this.dirty = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.saveSync();
    }, SAVE_DEBOUNCE_MS);
  }

  private saveSync(): void {
    try {
      const tempPath = `${this.filePath}.tmp`;
      rmSync(tempPath, { force: true });
      // 文件按时间正序存（日志语义）；load 的 sanitizeHistory 统一反转为"最新在前"
      writeFileSync(
        tempPath,
        `${JSON.stringify({ entries: [...this.entries].reverse() }, null, 2)}\n`,
        'utf8',
      );
      renameSync(tempPath, this.filePath);
      this.dirty = false;
    } catch (error) {
      logWarn('history', `历史写入失败：${String(error)}`);
    }
  }
}

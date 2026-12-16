// 壳级日志与全局崩溃捕获（本项目自研——两个参考项目都没有集中日志）。
// - 单文件滚动：shellbench.log 超过 2MB 向后轮转，保留 3 份
// - 全局兜底：uncaughtException / unhandledRejection 记录后继续运行（桌面应用宁可带病运行也不闪退）
// - 渲染进程崩溃由 window.ts 监听 render-process-gone 后调用 logError
// 日志只落本地，不做出口脱敏（脱敏在 IPC 出口 shared/scrub.ts 负责）。

import { app } from 'electron';
import { appendFile, mkdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

type LogLevel = 'info' | 'warn' | 'error';

const LOG_FILE = 'shellbench.log';
const MAX_BYTES = 2 * 1024 * 1024;
const KEEP_FILES = 3;

let logDirectory: string | null = null;
let writeChain: Promise<void> = Promise.resolve();
let knownBytes = 0;
let initialized = false;

export function initLogging(): void {
  if (initialized) return;
  initialized = true;
  logDirectory = join(app.getPath('userData'), 'logs');

  writeChain = writeChain
    .then(async () => {
      await mkdir(logDirectory as string, { recursive: true });
      try {
        knownBytes = (await stat(join(logDirectory as string, LOG_FILE))).size;
      } catch {
        knownBytes = 0;
      }
    })
    .catch(() => undefined);

  process.on('uncaughtException', error => {
    logError('uncaughtException', error);
  });
  process.on('unhandledRejection', reason => {
    logError('unhandledRejection', reason);
  });
}

async function rotateIfNeeded(): Promise<void> {
  if (!logDirectory || knownBytes < MAX_BYTES) return;
  const base = join(logDirectory, LOG_FILE);
  try {
    await rm(`${base}.${KEEP_FILES}`, { force: true });
    for (let index = KEEP_FILES - 1; index >= 1; index -= 1) {
      await rename(`${base}.${index}`, `${base}.${index + 1}`).catch(() => undefined);
    }
    await rename(base, `${base}.1`);
  } catch {
    // 轮转失败不阻塞写入（下一轮再试）
  }
  knownBytes = 0;
}

function write(level: LogLevel, scope: string, message: string): void {
  const line = `${new Date().toISOString()} [${level}] [${scope}] ${message}\n`;
  if (level === 'error') console.error(line.trimEnd());
  else console.log(line.trimEnd());

  if (!logDirectory) return;
  const target = join(logDirectory, LOG_FILE);
  knownBytes += Buffer.byteLength(line, 'utf8');
  writeChain = writeChain
    .then(async () => {
      await rotateIfNeeded();
      await appendFile(target, line, { encoding: 'utf8' });
    })
    .catch(() => undefined); // 日志写失败不能影响业务
}

export function logInfo(scope: string, message: string): void {
  write('info', scope, message);
}

export function logWarn(scope: string, message: string): void {
  write('warn', scope, message);
}

export function logError(scope: string, error: unknown): void {
  const detail =
    error instanceof Error ? (error.stack ?? error.message) : String(error);
  write('error', scope, detail);
}

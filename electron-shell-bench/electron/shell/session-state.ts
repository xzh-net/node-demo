// 会话持久化（D18/评审 Q5-Q8）：session.json 存 web 标签 URL + 退出时激活的 web 标签。
// - 纯净化 sanitizeSession（单测覆盖）：仅 http/https、去重、上限 20、activeUrl ∈ urls
// - I/O 仿 window-state：原子写（fs-safe）；防抖/开关/冲刷接线在 createShell
// - 只在 browser.restoreTabs=true 时读写（关闭即清，评审 Q6c）

import { readFile, rm } from 'node:fs/promises';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { logWarn } from './logging.ts';

const FILE_NAME = 'shellbench-session.json';
export const MAX_SESSION_TABS = 20;

export interface SessionSnapshot {
  /** 恢复的 web 标签 URL（已归一化、去重、上限） */
  urls: string[];
  /** 退出时激活的 web 标签（评审 Q8：仅当退出时激活的是 web 才持久化；必须 ∈ urls） */
  activeUrl?: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** 纯净化：坏值丢弃、http/https 白名单、去重、上限；activeUrl 不合法则省略。 */
export function sanitizeSession(raw: unknown): SessionSnapshot {
  const root = asRecord(raw);
  const list = Array.isArray(root.tabs)
    ? root.tabs
    : Array.isArray(root.urls)
      ? root.urls
      : [];
  const urls: string[] = [];
  for (const item of list) {
    if (urls.length >= MAX_SESSION_TABS) break;
    if (typeof item !== 'string') continue;
    try {
      const url = new URL(item.trim());
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      const normalized = url.toString();
      if (!urls.includes(normalized)) urls.push(normalized);
    } catch {
      // 非法 URL：丢弃
    }
  }
  let activeUrl: string | undefined;
  if (typeof root.activeUrl === 'string') {
    try {
      const normalized = new URL(root.activeUrl).toString();
      if (urls.includes(normalized)) activeUrl = normalized;
    } catch {
      // 非法 activeUrl：省略（评审 Q8）
    }
  }
  return activeUrl !== undefined ? { urls, activeUrl } : { urls };
}

function sessionFilePath(userDataDir: string): string {
  return join(userDataDir, FILE_NAME);
}

/** 读会话（缺文件/损坏 → 空会话，不抛）。 */
export async function loadSession(userDataDir: string): Promise<SessionSnapshot> {
  try {
    const text = await readFile(sessionFilePath(userDataDir), 'utf8');
    return sanitizeSession(JSON.parse(text));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      logWarn('session', `会话文件不可读，按空会话处理：${String(error)}`);
    }
    return { urls: [] };
  }
}

/**
 * 同步写会话（唯一写入口）：退出冲刷的进程时序不等异步回调——
 * 临时文件 + rename 两步必须都在处理器返回前完成，否则 rename 被截断、会话丢失
 * （e2e 间歇失败实证的竞态）；防抖路径同样用它（文件极小，同步开销可忽略）。
 */
export function saveSessionSync(userDataDir: string, snapshot: SessionSnapshot): void {
  const clean = sanitizeSession(snapshot);
  const target = sessionFilePath(userDataDir);
  const tempPath = `${target}.tmp`;
  rmSync(tempPath, { force: true });
  writeFileSync(tempPath, `${JSON.stringify(clean, null, 2)}\n`, 'utf8');
  renameSync(tempPath, target);
}

/** 清除会话文件（restoreTabs 关闭时，评审 Q6c——重开从当下重新积累）。 */
export async function clearSession(userDataDir: string): Promise<void> {
  await rm(sessionFilePath(userDataDir), { force: true });
}

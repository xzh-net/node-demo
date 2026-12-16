// 原子写文件：所有"配置/状态落盘"的唯一写入口。
// 要点：
// - 临时文件带随机名且用 wx（排他创建）打开——防止攻击者预置同名 symlink 指向别处
// - rename 原子替换：读者要么看到完整旧文件、要么看到完整新文件，不会读到半截
// - 失败时清理临时文件，不留垃圾

import { randomBytes } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

export async function atomicWriteFile(filePath: string, data: string): Promise<void> {
  const directory = dirname(filePath);
  await mkdir(directory, { recursive: true });

  const tempPath = join(
    directory,
    `.${basename(filePath)}.${randomBytes(6).toString('hex')}.tmp`,
  );

  try {
    await writeFile(tempPath, data, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    await rename(tempPath, filePath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

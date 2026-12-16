// 凭据存储（P1 商用补齐）：safeStorage 加密 + 拒绝明文落盘。
// 规则：加密不可用时 save 直接抛错（绝不退回明文）；读回时解密失败返回 null
// （文件可能来自另一台机器——safeStorage 密钥与 DPAPI 绑定）。
// 本期无消费方（业务清零），这是给未来业务的标准件；API 即文档。

import { safeStorage } from 'electron';
import { readFile } from 'node:fs/promises';
import { atomicWriteFile } from './fs-safe.ts';

export function isEncryptionAvailable(): boolean {
  return safeStorage.isEncryptionAvailable();
}

/** 明文 → 可落盘的加密串；加密不可用抛错（拒绝明文）。 */
export function encryptSecret(plain: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('shellbench: 系统加密存储不可用，拒绝保存明文凭据');
  }
  return safeStorage.encryptString(plain).toString('base64');
}

/** 加密串 → 明文；损坏/跨机器不可解时返回 null。 */
export function decryptSecret(stored: string): string | null {
  if (!safeStorage.isEncryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(Buffer.from(stored, 'base64'));
  } catch {
    return null;
  }
}

/** 加密保存到文件（原子写 + 0o600，由 fs-safe 统一保证）。 */
export async function saveSecret(filePath: string, plain: string): Promise<void> {
  await atomicWriteFile(filePath, encryptSecret(plain));
}

/** 读取并解密；文件不存在或不可解返回 null。 */
export async function loadSecret(filePath: string): Promise<string | null> {
  try {
    const stored = (await readFile(filePath, 'utf8')).trim();
    if (!stored) return null;
    return decryptSecret(stored);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    return null;
  }
}

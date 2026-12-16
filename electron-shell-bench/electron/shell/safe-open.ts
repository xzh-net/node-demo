// 外部打开的唯一出口：协议白名单。
// shell.openExternal 的风险在于 url 可能是 file://、UNC（\\host\share）或自定义
// 应用协议——它们能拉起本地程序或访问局内资源。这里只放行明确安全的四类 scheme。

import { shell } from 'electron';

const ALLOWED_PROTOCOLS = new Set(['https:', 'http:', 'mailto:', 'tel:']);

/** 尝试在系统浏览器/默认应用中打开；返回是否放行（不放行时静默拒绝）。 */
export function openExternalSafely(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return false;
    void shell.openExternal(parsed.href);
    return true;
  } catch {
    return false;
  }
}

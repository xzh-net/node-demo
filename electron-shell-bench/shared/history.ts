// 浏览历史净化（D20）：仅 http/https、按 URL 去重（新在前）、上限100、坏值丢弃。
// HistoryEntry 为 history:list 契约与 HistoryStore 的共同形状（shared 单一来源）。

export interface HistoryEntry {
  url: string;
  title: string;
  visitedAt: number;
}

export const MAX_HISTORY = 100;

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** 任意输入 → 合法历史条目数组（去重移头、上限100；非 http/https 与坏值丢弃）。 */
export function sanitizeHistory(raw: unknown): HistoryEntry[] {
  const root = asRecord(raw);
  const list = Array.isArray(root.entries) ? root.entries : [];
  const byUrl = new Map<string, HistoryEntry>();
  for (const item of list) {
    const record = asRecord(item);
    if (typeof record.url !== 'string') continue;
    let normalized: string;
    try {
      const url = new URL(record.url.trim());
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      normalized = url.toString();
    } catch {
      continue; // 非法 URL 丢弃
    }
    byUrl.delete(normalized); // 去重：旧记录让位，新的移到头部（Map 保插入序）
    byUrl.set(normalized, {
      url: normalized,
      title: typeof record.title === 'string' ? record.title : '',
      visitedAt: typeof record.visitedAt === 'number' ? record.visitedAt : Date.now(),
    });
    if (byUrl.size > MAX_HISTORY) {
      // 超上限：淘汰最旧（首个键）
      const oldest = byUrl.keys().next().value;
      if (oldest !== undefined) byUrl.delete(oldest);
    }
  }
  // 新记录在前（插入序反转：最近访问排头）
  return [...byUrl.values()].reverse();
}

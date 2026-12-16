// 错误 → 可安全展示的单行消息。
// 两步：提取（Error 只取 message，其他类型序列化）→ 脱敏（scrubText）→ 截断。

import { scrubText } from './scrub.ts';

const MAX_MESSAGE_LENGTH = 400;

export function toScrubbedMessage(error: unknown): string {
  let raw: string;
  if (error instanceof Error) {
    raw = error.message || error.name || '未知错误';
  } else if (typeof error === 'string') {
    raw = error;
  } else {
    try {
      raw = JSON.stringify(error) ?? String(error);
    } catch {
      raw = String(error);
    }
  }

  const cleaned = scrubText(raw).replace(/\s+/g, ' ').trim();
  return cleaned.length > MAX_MESSAGE_LENGTH
    ? `${cleaned.slice(0, MAX_MESSAGE_LENGTH)}…`
    : cleaned;
}

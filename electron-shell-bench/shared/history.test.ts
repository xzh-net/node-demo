// 浏览历史净化测试（D20 Review Focus#2：污染面/去重/上限逐条锁）

import { describe, expect, it } from 'vitest';
import { MAX_HISTORY, sanitizeHistory } from './history.ts';

describe('sanitizeHistory', () => {
  it('仅 http/https、坏值丢弃', () => {
    const entries = sanitizeHistory({
      entries: [
        { url: 'https://a.example/', title: 'A', visitedAt: 1 },
        { url: 'javascript:alert(1)' },
        { url: 'ftp://x/' },
        42,
        { url: 'not a url' },
        null,
      ],
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].url).toBe('https://a.example/');
    expect(entries[0].title).toBe('A');
    expect(entries[0].visitedAt).toBe(1);
  });

  it('按 URL 去重且新记录移到头部（标题随之更新）', () => {
    const entries = sanitizeHistory({
      entries: [
        { url: 'https://a.example/', title: 'A', visitedAt: 1 },
        { url: 'http://b.example/', title: 'B', visitedAt: 2 },
        { url: 'https://a.example/', title: 'A2', visitedAt: 3 },
      ],
    });
    expect(entries.map(e => e.url)).toEqual(['https://a.example/', 'http://b.example/']);
    expect(entries[0].title).toBe('A2');
    expect(entries[0].visitedAt).toBe(3);
  });

  it('上限100：保留最新、淘汰最旧', () => {
    const entries = sanitizeHistory({
      entries: Array.from({ length: 130 }, (_, i) => ({
        url: `https://h${i}.example/`,
        visitedAt: i,
      })),
    });
    expect(entries).toHaveLength(MAX_HISTORY);
    expect(entries[0].url).toBe('https://h129.example/'); // 最新在头部
    expect(entries[99].url).toBe('https://h30.example/'); // 最旧被淘汰
  });

  it('空/垃圾输入 → 空数组', () => {
    expect(sanitizeHistory(null)).toEqual([]);
    expect(sanitizeHistory({})).toEqual([]);
    expect(sanitizeHistory({ entries: 'nope' })).toEqual([]);
  });
});

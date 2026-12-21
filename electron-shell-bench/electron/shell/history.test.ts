// HistoryStore 存取往返（D20）：record → flushSync → 重新 load；updateTitle 补标题；list 截断

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HistoryStore } from './history.ts';

describe('HistoryStore', () => {
  it('record → flushSync → 重新 load 往返保持；updateTitle 补标题', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sb-history-'));
    const store = new HistoryStore(dir);
    await store.load();
    store.record('https://a.example/');
    store.updateTitle('https://a.example/', '页面A');
    store.record('https://b.example/');
    store.flushSync();

    const again = new HistoryStore(dir);
    await again.load();
    expect(again.list(10).map(e => `${e.url}|${e.title}`)).toEqual([
      'https://b.example/|', // 最新在前
      'https://a.example/|页面A',
    ]);
    expect(again.list(1)).toHaveLength(1); // limit 截断
    expect(store.list(10)).toHaveLength(2); // 内存态同步可见
  });

  it('非 http/https 的 record 被忽略；updateTitle 对未知 url 无副作用', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sb-history-2'));
    const store = new HistoryStore(dir);
    await store.load();
    store.record('javascript:alert(1)');
    store.record('about:blank');
    store.updateTitle('https://never.example/', 'x');
    expect(store.list(10)).toEqual([]);
  });

  it('文件缺失/损坏 → 空历史（不抛）', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sb-history-3'));
    expect((await (async () => {
      const s = new HistoryStore(dir);
      await s.load();
      return s;
    })()).list(10)).toEqual([]);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(join(dir, 'history.json'), 'not-json', 'utf8');
    const s2 = new HistoryStore(dir);
    await s2.load();
    expect(s2.list(10)).toEqual([]);
  });
});

// 会话持久化（D18/评审 Q5-Q8）：sanitizeSession 纯净化 + 临时目录 I/O 往返。

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clearSession, loadSession, saveSessionSync, sanitizeSession } from './session-state.ts';

describe('sanitizeSession（纯净化）', () => {
  it('仅 http/https、去重、上限 20、坏值丢弃', () => {
    expect(
      sanitizeSession({
        tabs: [
          'https://a.example/',
          'http://b.example/',
          'javascript:alert(1)',
          'ftp://x/',
          42,
          'https://a.example/',
        ],
      }).urls,
    ).toEqual(['https://a.example/', 'http://b.example/']);
    expect(
      sanitizeSession({ tabs: Array.from({ length: 30 }, (_, i) => `https://h${i}.example/`) }).urls,
    ).toHaveLength(20);
    expect(sanitizeSession(null).urls).toEqual([]);
  });

  it('activeUrl 必须 ∈ urls 否则省略（评审 Q8），合法时保留', () => {
    expect(
      sanitizeSession({ tabs: ['https://a.example/'], activeUrl: 'https://a.example/' }).activeUrl,
    ).toBe('https://a.example/');
    expect(
      sanitizeSession({ tabs: ['https://a.example/'], activeUrl: 'https://evil.example/' }).activeUrl,
    ).toBeUndefined();
    expect(
      sanitizeSession({ tabs: ['https://a.example/'], activeUrl: 'javascript:alert(1)' }).activeUrl,
    ).toBeUndefined();
  });
});

describe('session-state I/O（临时目录往返）', () => {
  it('saveSessionSync → loadSession 往返保持；clear 后读为空', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sb-session-'));
    saveSessionSync(dir, { urls: ['https://a.example/'], activeUrl: 'https://a.example/' });
    expect(await loadSession(dir)).toEqual({
      urls: ['https://a.example/'],
      activeUrl: 'https://a.example/',
    });
    await clearSession(dir);
    expect((await loadSession(dir)).urls).toEqual([]);
  });

  it('文件缺失/损坏 → 空会话（不抛）', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sb-session-empty-'));
    expect((await loadSession(dir)).urls).toEqual([]);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(join(dir, 'shellbench-session.json'), 'not-json', 'utf8');
    expect((await loadSession(dir)).urls).toEqual([]);
  });

  it('saveSessionSync 覆盖写 + 往返（进程退出前必然完成的落盘路径）', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sb-session-sync-'));
    saveSessionSync(dir, { urls: ['https://sync.example/'], activeUrl: 'https://sync.example/' });
    expect(await loadSession(dir)).toEqual({
      urls: ['https://sync.example/'],
      activeUrl: 'https://sync.example/',
    });
    // 覆盖写 + 清除
    saveSessionSync(dir, { urls: ['https://two.example/'] });
    expect((await loadSession(dir)).urls).toEqual(['https://two.example/']);
    await clearSession(dir);
    expect((await loadSession(dir)).urls).toEqual([]);
  });
});

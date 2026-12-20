// 标签契约 guard（D12：terminal kind 纳入——漏改会让渲染端丢弃含终端的快照）。
import { describe, expect, it } from 'vitest';
import { isTabKind, isTabRecord, isTabsSnapshot } from './tab.ts';

describe('tab guard', () => {
  it('识别三种 kind：feature / web / terminal', () => {
    expect(isTabKind('feature')).toBe(true);
    expect(isTabKind('web')).toBe(true);
    expect(isTabKind('terminal')).toBe(true);
    expect(isTabKind('iframe')).toBe(false);
  });

  it('terminal 记录与含终端标签的快照通过 guard', () => {
    const terminal = { id: 'term-1', kind: 'terminal', title: '终端 1', closeable: true };
    expect(isTabRecord(terminal)).toBe(true);
    expect(isTabsSnapshot({ tabs: [terminal], activeId: 'term-1', revision: 3 })).toBe(true);
  });
});

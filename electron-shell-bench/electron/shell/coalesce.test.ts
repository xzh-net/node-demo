import { describe, expect, it } from 'vitest';
import { coalesce } from './coalesce.ts';

describe('coalesce（事件合并）', () => {
  it('同步批次内多次触发只执行一次，且带最后一次参数', async () => {
    const calls: number[] = [];
    const push = coalesce((value: number) => calls.push(value));

    push(1);
    push(2);
    push(3);
    expect(calls).toEqual([]); // 微任务前不执行

    await Promise.resolve();
    expect(calls).toEqual([3]); // 只有最后一次
  });

  it('不同批次分别执行', async () => {
    const calls: string[] = [];
    const push = coalesce((value: string) => calls.push(value));

    push('a');
    await Promise.resolve();
    push('b');
    await Promise.resolve();

    expect(calls).toEqual(['a', 'b']);
  });

  it('空参数批次也能合并', async () => {
    let count = 0;
    const tick = coalesce(() => {
      count += 1;
    });
    tick();
    tick();
    await Promise.resolve();
    expect(count).toBe(1);
  });
});

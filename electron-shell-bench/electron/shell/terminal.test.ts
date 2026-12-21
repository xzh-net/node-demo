// 终端托管生命周期（评审 Critical 回归锁）：
// - 重入 spawn（StrictMode 双挂载 / HMR 重挂会真实触发）：旧 pty 的退出回调
//   不得清掉新注册的 pty、不得误报「已退出」——否则键盘失灵 + 孤儿进程
// - 自然退出：清 map + 回传 onExit（标题标记）
// - 主动 kill（关标签/重入先杀）：不回传 onExit（标签已关或新 shell 存活）

import { describe, expect, it } from 'vitest';
import { TerminalManager } from './terminal.ts';

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

function createManager(): { manager: TerminalManager; exits: string[] } {
  const exits: string[] = [];
  const manager = new TerminalManager({
    sendData: () => undefined,
    onExit: tabId => exits.push(tabId),
  });
  return { manager, exits };
}

describe('TerminalManager 生命周期', () => {
  it('重入 spawn：旧 pty 退出不清新 pty、不误报 onExit', async () => {
    const { manager, exits } = createManager();
    try {
      manager.spawn('t1', 80, 24);
      manager.spawn('t1', 80, 24); // 重入：先杀旧、再开新（StrictMode 双挂载即此路径）
      await sleep(800); // 等旧 pty 的异步退出事件到来
      expect(manager.has('t1')).toBe(true); // 新 pty 仍在（修复前：被旧回调误删）
      expect(exits).toEqual([]); // 未误报「已退出」（修复前：['t1'])
    } finally {
      manager.killAll();
    }
  });

  it('自然退出：清 map 并回传 onExit', async () => {
    const { manager, exits } = createManager();
    manager.spawn('t2', 80, 24);
    manager.input('t2', 'exit\r'); // shell 正常退出
    await expect
      .poll(() => exits, { timeout: 10_000 })
      .toContain('t2');
    expect(manager.has('t2')).toBe(false);
    manager.killAll();
  });

  it('主动 kill：清 map 但不回传 onExit（标签已关/新 shell 存活）', async () => {
    const { manager, exits } = createManager();
    try {
      manager.spawn('t3', 80, 24);
      manager.kill('t3');
      await sleep(600);
      expect(manager.has('t3')).toBe(false);
      expect(exits).toEqual([]);
    } finally {
      manager.killAll();
    }
  });
});

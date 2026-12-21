// 终端托管生命周期（评审 Critical 回归锁）：
// - 重入 spawn（StrictMode 双挂载 / HMR 重挂会真实触发）：旧 pty 的退出回调
//   不得清掉新注册的 pty、不得误报「已退出」——否则键盘失灵 + 孤儿进程
// - 自然退出：清 map + 回传 onExit（标题标记）
// - 主动 kill（关标签/重入先杀）：不回传 onExit（标签已关或新 shell 存活）

import { describe, expect, it } from 'vitest';
import { TerminalManager, resolveShellArgv } from './terminal.ts';

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

function createManager(): { manager: TerminalManager; exits: string[] } {
  const exits: string[] = [];
  const manager = new TerminalManager({
    sendData: () => undefined,
    shell: () => '', // ''=自动（ComSpec/平台回退）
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

describe('resolveShellArgv（D18/评审 Q7：shell 设置 argv 语义）', () => {
  it('空串 = 自动回退（ComSpec → 平台默认）', () => {
    expect(resolveShellArgv('', { ComSpec: 'C:/Windows/cmd.exe' }, 'win32')).toEqual({
      command: 'C:/Windows/cmd.exe',
      args: [],
    });
    expect(resolveShellArgv('', {}, 'win32')).toEqual({ command: 'powershell.exe', args: [] });
    expect(resolveShellArgv('', { SHELL: '/bin/zsh' }, 'linux')).toEqual({
      command: '/bin/zsh',
      args: [],
    });
    expect(resolveShellArgv('', {}, 'linux')).toEqual({ command: '/bin/bash', args: [] });
  });

  it('argv 风格拆分：空格分隔参数、双引号包含空格路径', () => {
    expect(resolveShellArgv('pwsh -NoLogo', {}, 'win32')).toEqual({
      command: 'pwsh',
      args: ['-NoLogo'],
    });
    expect(
      resolveShellArgv('"C:/Program Files/PowerShell/7/pwsh.exe" -NoLogo', {}, 'win32'),
    ).toEqual({ command: 'C:/Program Files/PowerShell/7/pwsh.exe', args: ['-NoLogo'] });
    expect(resolveShellArgv('  bash  -l  ', {}, 'linux')).toEqual({
      command: 'bash',
      args: ['-l'],
    });
  });

  it('破损输入（只有引号/空白）回退自动，不产出空 command', () => {
    expect(resolveShellArgv('"', {}, 'win32').command).toBe('powershell.exe');
    expect(resolveShellArgv('   ', {}, 'win32').command).toBe('powershell.exe');
  });
});

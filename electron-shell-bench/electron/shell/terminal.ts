// 终端托管（D12）：node-pty 在主进程持有真实 shell 进程——
// - 数据流：pty.onData → term:data 事件广播（渲染端按 tabId 写入对应 xterm）
// - 生命周期：term:spawn 创建（同 tabId 重入 = 先杀旧再开新，防孤儿进程）、
//   tabs:close / 关窗 killAll（Windows 下子进程不随父进程自动退出，必须显式杀）
// - 退出回传：onExit → 注册表标题标记「已退出」

import { spawn as ptySpawn } from '@homebridge/node-pty-prebuilt-multiarch';
import type { IPty } from '@homebridge/node-pty-prebuilt-multiarch';

export interface TerminalManagerDeps {
  /** term:data 广播（createShell 接 sendEvent） */
  sendData(tabId: string, data: string): void;
  /** 进程退出回调（注入方更新注册表标题） */
  onExit(tabId: string): void;
  /** 启动 shell 设置（D18：''=自动；resolveShellArgv 解析为 argv，评审 Q7） */
  shell(): string;
}

/**
 * shell 设置解析（D18/评审 Q7）：argv 风格——空格分隔参数、双引号包住含空格路径；
 * 空串与破损输入（只有引号/空白）回退自动（ComSpec → 平台默认）。
 */
export function resolveShellArgv(
  setting: string,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
): { command: string; args: string[] } {
  const auto = (): { command: string; args: string[] } => ({
    command: env.ComSpec ?? (platform === 'win32' ? 'powershell.exe' : (env.SHELL ?? '/bin/bash')),
    args: [],
  });
  const trimmed = setting.trim();
  if (trimmed === '') return auto();
  const tokens: string[] = [];
  let current = '';
  let inQuotes = false;
  for (const ch of trimmed) {
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === ' ' && !inQuotes) {
      if (current) tokens.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current) tokens.push(current);
  if (tokens.length === 0) return auto();
  return { command: tokens[0], args: tokens.slice(1) };
}

export class TerminalManager {
  private readonly ptys = new Map<string, IPty>();
  private readonly deps: TerminalManagerDeps;

  constructor(deps: TerminalManagerDeps) {
    this.deps = deps;
  }

  /** 启动（或重启）某标签的 shell。cols/rows 来自渲染端 xterm 实测尺寸。 */
  spawn(tabId: string, cols: number, rows: number): void {
    this.kill(tabId); // 重入保护：不残留旧进程
    const { command, args } = resolveShellArgv(this.deps.shell(), process.env, process.platform);
    const cwd = process.env.USERPROFILE ?? process.env.HOME ?? '.';
    const env = Object.fromEntries(
      Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
    );
    let pty: IPty;
    try {
      pty = ptySpawn(command, args, { name: 'xterm-color', cols, rows, cwd, env });
    } catch (error) {
      // 同步 spawn 失败（如可执行文件不存在）→ 通道拒绝 → 渲染端 reportIpcError 反馈（评审：原静默空白）
      throw new Error(`终端启动失败：${command}——${String(error)}`, { cause: error });
    }
    pty.onData(data => this.deps.sendData(tabId, data));
    pty.onExit(() => {
      // 身份校验：只处理「当前注册的这个 pty」的退出——重入 spawn 先杀旧再开新，
      // 旧 pty 的异步退出若不校验会误删新 pty（键盘失灵）并误报「已退出」（评审 Critical）
      if (this.ptys.get(tabId) !== pty) return;
      this.ptys.delete(tabId);
      this.deps.onExit(tabId);
    });
    this.ptys.set(tabId, pty);
  }

  /** 观测：该标签当前是否持有存活 pty（单测/诊断用）。 */
  has(tabId: string): boolean {
    return this.ptys.has(tabId);
  }

  input(tabId: string, data: string): void {
    this.ptys.get(tabId)?.write(data);
  }

  resize(tabId: string, cols: number, rows: number): void {
    try {
      this.ptys.get(tabId)?.resize(cols, rows);
    } catch {
      // 进程刚退出/尺寸竞态：忽略（下一次输入会暴露真实状态）
    }
  }

  kill(tabId: string): void {
    const pty = this.ptys.get(tabId);
    if (!pty) return;
    this.ptys.delete(tabId);
    try {
      pty.kill();
    } catch {
      // 已退出：忽略
    }
  }

  killAll(): void {
    for (const tabId of [...this.ptys.keys()]) this.kill(tabId);
  }
}

// CDP 接缝（决议 D3 进程内机制）：基于 webContents.debugger 的最小会话。
// 定位：未来 AI 测试脚本驱动页面的入口——本项目只提供"attach + 命令白名单 +
// 事件中继"，不实现任何测试语义。外部驱动（Playwright 等）走环境变量门控的
// remote-debugging-port（createShell 里，SHELLBENCH_CDP_PORT，默认关闭）。
// 尚未接入 IPC：等 AI 测试业务落地时再登记通道（契约完备性断言会强制同步）。

import type { WebContents } from 'electron';

/** 允许发送的 CDP 方法白名单（按需扩展；宁缺毋滥——命令是执行面）。 */
const ALLOWED_METHODS: ReadonlySet<string> = new Set([
  'Runtime.enable',
  'Runtime.evaluate',
  'Page.enable',
  'Page.navigate',
  'Page.captureScreenshot',
  'Page.getNavigationHistory',
  'Network.enable',
  'Network.disable',
]);

export interface CdpSession {
  /** 发送白名单内的 CDP 命令；不在白名单直接抛错。 */
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
  /** 订阅 CDP 事件；返回取消订阅函数。 */
  onEvent(handler: (method: string, params: unknown) => void): () => void;
  /** 结束会话（幂等）。 */
  detach(): void;
}

/**
 * 附加调试会话。每个 WebContents 同时只允许一个会话（debugger API 本身如此），
 * 重复 attach 抛错而不是静默抢占。
 */
export function attachCdp(
  contents: WebContents,
  onEvent: (method: string, params: unknown) => void,
): CdpSession {
  if (contents.isDestroyed()) throw new Error('shellbench: 页面已销毁，无法附加调试会话');
  if (contents.debugger.isAttached()) throw new Error('shellbench: 该页面已有调试会话');

  contents.debugger.attach('1.3');
  const listener = (_event: Electron.Event, method: string, params: unknown): void => {
    onEvent(method, params);
  };
  contents.debugger.on('message', listener);

  let detached = false;
  return {
    async send(method, params) {
      if (detached) throw new Error('shellbench: 调试会话已断开');
      if (!ALLOWED_METHODS.has(method)) {
        throw new Error(`shellbench: CDP 方法不在白名单：${method}`);
      }
      return contents.debugger.sendCommand(method, params);
    },
    onEvent(handler) {
      const wrapped = (_event: Electron.Event, eventMethod: string, eventParams: unknown): void => {
        handler(eventMethod, eventParams);
      };
      contents.debugger.on('message', wrapped);
      return () => {
        contents.debugger.removeListener('message', wrapped);
      };
    },
    detach() {
      if (detached) return;
      detached = true;
      contents.debugger.removeListener('message', listener);
      if (contents.debugger.isAttached()) contents.debugger.detach();
    },
  };
}

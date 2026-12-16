// 主进程 IPC 的唯一注册点。
// 每个通道在这里登记一次，defineHandler 统一负责四件事：
//   1) 发送方鉴权（authorize.ts，fail-closed）
//   2) 入参/返回由 IpcMap 类型对齐（漏写契约编译不过）
//   3) 错误出口统一：scrub 脱敏 + shellbench:通道 前缀 + cause 保留给日志
//   4) 业务 handler 不需要自己 try/catch 这套样板
// 全仓禁止绕过本函数直接 ipcMain.handle（见 docs/DEVELOPMENT.md）。

import { ipcMain } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import type { InvokeChannel } from '../../../shared/ipc-channels.ts';
import type { InvokeArgs, InvokeResult } from '../../../shared/ipc.ts';
import { toScrubbedMessage } from '../../../shared/to-message.ts';
import { isAuthorizedSender } from './authorize.ts';

export type IpcHandler<C extends InvokeChannel> = (
  args: InvokeArgs<C>,
  event: IpcMainInvokeEvent,
) => InvokeResult<C> | Promise<InvokeResult<C>>;

export function defineHandler<C extends InvokeChannel>(channel: C, handler: IpcHandler<C>): void {
  ipcMain.handle(channel, async (event, ...rawArgs) => {
    if (!isAuthorizedSender(event.senderFrame?.url)) {
      throw new Error(`shellbench:${channel}: 未授权的调用来源`);
    }
    try {
      return await handler(rawArgs as InvokeArgs<C>, event);
    } catch (error) {
      throw new Error(`shellbench:${channel}: ${toScrubbedMessage(error)}`, { cause: error });
    }
  });
}

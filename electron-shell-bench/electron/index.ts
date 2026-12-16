// ★ 业务接入点——换业务只改这个文件（设计 §5.2）。
// 当前业务 = 两个静态展示页（demo），无额外 IPC 通道。
// 新业务三步：1) 在 shared/ipc-channels.ts + ipc-map.ts 登记通道（漏一处编译不过）
//            2) 在此用 handlers 注册实现  3) 渲染端经 window.shellbench.invoke 调用

import type { ShellConfig } from './shell/index.ts';

export const shellConfig: ShellConfig = {
  entry: 'src/index.html',
  handlers: {},
};

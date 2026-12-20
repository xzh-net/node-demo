// ★ 业务接入点（主进程侧）——换业务主要改这个文件。
// 当前业务 = 工作台（demo），无额外 IPC 通道。
// 新业务三步：1) 在 shared/ipc-channels.ts + ipc-map.ts 登记通道（漏一处编译不过）
//            2) 在此用 handlers 注册实现  3) 渲染端经 window.shellbench.invoke 调用
// 加页面两步（与本文件的 featureTabs 成对）：组件写进 src/pages/ 并在 src/pages/index.ts
// registerPage；只登记一侧的表现是"有标签无页面 / 有页面无标签"。

import type { ShellConfig } from './shell/index.ts';

export const shellConfig: ShellConfig = {
  entry: 'src/index.html',
  handlers: {},
  // 工作台标签（对应组件在 src/pages/index.ts 注册）
  featureTabs: [{ id: 'home', route: '#/', title: '工作台' }],
  // 帮助菜单的业务导航项
  helpNavigation: [{ label: '工作台', route: '#/' }],
};

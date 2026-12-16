// 主进程引导（薄层）：userData 覆盖 → 单实例锁 → 创建壳 → 二次启动聚焦。
// 所有实际工作都在 electron/shell/（壳）与 electron/index.ts（业务配置）里。

import { app } from 'electron';
import { createShell } from './shell/index.ts';
import { shellConfig } from './index.ts';

// 顺序要求：
// 1. setName —— userData 默认路径由 app.name 推导，必须先定名再取锁/取路径
// 2. userData 覆盖 —— 必须在 requestSingleInstanceLock 之前：锁按 userData 路径
//    判定，e2e 用 SHELLBENCH_USER_DATA_DIR 隔离时，锁也要跟着隔离目录走
app.setName('ShellBench');
const userDataOverride = process.env.SHELLBENCH_USER_DATA_DIR;
if (userDataOverride) app.setPath('userData', userDataOverride);

const hasLock = app.requestSingleInstanceLock();

if (!hasLock) {
  // 输者零 setup 直接退出：不注册任何 handler、不进 whenReady，
  // 避免双实例在 userData/端口上互相踩踏（设计 §5.4 单实例语义）。
  app.quit();
} else {
  const shell = createShell(shellConfig);
  app.on('second-instance', () => {
    shell.showMainWindow();
  });
}

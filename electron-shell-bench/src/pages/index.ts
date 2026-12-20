// ★ 业务渲染端接入点——业务页面在此注册（与主进程侧 ShellConfig.featureTabs 成对）。
// 加页面两步：1) 在本目录写组件  2) registerPage('#/路由', 组件) 登记；
// 同时在 electron/index.ts 的 featureTabs 登记标签（漏一侧 = 有标签无页面 / 有页面无标签）。

import { registerPage } from '../page-registry.ts';
import WorkbenchPage from './Workbench.tsx';

registerPage('#/', WorkbenchPage);

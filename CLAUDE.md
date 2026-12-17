# node-demo —— 会话入口（新对话从这里开始）

> 本文件是 AI 协作的定位入口：读完它就知道这是什么、做到哪了、规矩是什么、往哪走。
> 人类阅读入口见各文件 `README.md`。

## 一、这是什么仓库

`node-demo` = Node/桌面技术**合集仓库**（与作者的 java-demo / python-demo / scala-demo 同系列），每个子目录是一个独立子项目。

**当前唯一子项目：`electron-shell-bench/` = ShellBench**——业务无关的通用 Electron 桌面应用壳。
定位：把"每个 Electron 项目都要重做一遍"的部分（生命周期、IPC 契约、安全基线、配置、标签页/内嵌浏览器表面、设置页）做成**可整目录移植的底座**；最终服务于"AI 辅助 Web 应用测试"等业务（本期只留接缝，未实现）。

## 二、当前状态（截至 2026-12-17）

- **P0 + P1 全部完成并入库**（5 个提交，`git log` 查看；工作区应保持干净）
- 全链验证命令（全部应为绿）：

```bash
cd electron-shell-bench
npx tsc -b && npx eslint . && npx vitest run && npm run build && npx playwright test
# 期望：tsc/eslint 0 错误、vitest 69 用例、e2e 2 项通过
npm run package   # 打包 NSIS+便携版到 release/（Electron 下载慢时设 ELECTRON_MIRROR=npmmirror）
```

**已具备的能力**：三层 IPC 契约（编译期完备性断言）+ defineHandler 唯一站点（sender 鉴权/错误脱敏）；
`shellbench://` 生产 CSP、导航钉死、外链白名单、原子写、日志+崩溃捕获；
混合标签模型（web WebContentsView + feature 路由页）、地址归一化、CDP 接缝（进程内白名单 + `SHELLBENCH_CDP_PORT` 门控）；
设置页五控件+搜索 catalog+保留键校验；窗口状态持久化、splash、托盘、菜单（无边框下仅作加速器载体）、更新器状态机（无 feed 恒禁用）、自绘窗口按钮、暗色主题；
dev 专属 F12/Ctrl+Shift+I 开发者工具（生产零占用）。

**明确没做**（详见 `docs/DESIGN.md` §8、`docs/任务清单.md`"未来事项"）：
AI 测试执行器、插件沙箱、OAuth、SSH、net-guard(SSRF)、多窗口、OS 深链接、更新器真实发布通道、应用图标与代码签名。

## 三、文档地图（按意图跳转）

| 你想做什么 | 读这里 |
|---|---|
| 了解设计全貌与每个决策的来龙去脉（D1–D6） | `electron-shell-bench/docs/设计文档.md` |
| 理解架构 / **把壳移植到新项目** | `electron-shell-bench/docs/DESIGN.md` |
| **动手改代码**（目录规则、命名、IPC/设置开发流程、提交约定、实测坑） | `electron-shell-bench/docs/DEVELOPMENT.md` |
| 查进度、变更记录、**未来事项清单** | `electron-shell-bench/docs/任务清单.md` |
| **底层增强**：参考项目（marudesk-master-g）有哪些可借的思想 | `electron-shell-bench/docs/G-PATTERNS.md` |
| 使用与快速开始 | `electron-shell-bench/README.md` |

## 四、硬约束（违反即错）

1. **独立重构建（设计文档 §3 C1）**：参考项目 `C:\Users\admin\Desktop\marudesk-master-g` **只借思想不抄代码**；
   禁止其品牌命名（maru/marudesk）。本项目命名体系：产品 **ShellBench**、包 `electron-shell-bench`、
   appId `com.shellbench.app`、bridge `window.shellbench`、错误前缀 `shellbench:`、环境变量 `SHELLBENCH_*`、协议 `shellbench://`。
2. **壳边界**：`electron/shell/` 禁止 import 业务文件与 `src/**`（只许 shell 自身 + `shared/`）——
   ESLint `no-restricted-imports` + `electron/shell/boundary.test.ts` 双重守护，**不许绕过**。
3. **IPC 契约同步**：新增通道必须同时改 `shared/ipc-channels.ts`（登记）+ `shared/ipc-map.ts`（args/result），
   漏一处 = 编译失败（这是设计，不是故障）；主进程唯一注册点 `defineHandler`，禁止裸 `ipcMain.handle`。
4. **数据信任边界**：磁盘/IPC 进来的数据一律过 `sanitize/coerce`；坏值回落默认不抛错。
5. **状态镜像**：主进程权威，渲染端 zustand 只跟随推送，不本地猜状态。

## 五、两条发展路径

**A. 业务开发**（下一步最可能）：
1. 拷 `electron/shell/` + `shared/` + `preload.ts`（或直接在本仓库加业务——边界已隔离）
2. `shared/ipc-channels.ts` + `ipc-map.ts` 登记业务通道 → `electron/index.ts` 的 `handlers` 写实现
3. 渲染端 `window.shellbench.invoke/on`；设置项按 `DEVELOPMENT.md` §6 流程加
- 未来业务是"AI 辅助 Web 测试"：接缝已留好——`registerCapability()` 注册表、CDP 通道待登记、
  地址归一化已含 localhost/内网优先 http（测试台场景）

**B. 底层增强**：
- 素材库 = `docs/G-PATTERNS.md`（哪些思想可从 -g 借、按什么方式借）
- 已知边界 = `docs/DESIGN.md` §8；待办 = `docs/任务清单.md`"未来事项"
- 新坑必须回填 `docs/DEVELOPMENT.md` §9（实测坑清单），设计变更追加 `设计文档.md` 决议（Dx）

## 六、常用命令

```bash
npm run dev          # 开发（Vite + Electron 热重启；窗口三行 chrome + 标签页）
npm run test:unit    # vitest 69 用例
npm run test:e2e     # 构建 + Playwright 冒烟（独立 userData）
npm run lint / typecheck / build / package
```

环境变量：`SHELLBENCH_USER_DATA_DIR`（测试隔离，参与单实例锁）、`SHELLBENCH_CDP_PORT`（外部 CDP，默认关）。

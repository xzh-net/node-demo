# ShellBench（electron-shell-bench）

**业务无关的通用 Electron 桌面应用壳**——把"每个 Electron 项目都要重做一遍"的部分（生命周期、进程通信、安全基线、配置、标签页与内嵌浏览器表面、设置页）做成一个可整目录移植的底座，为后续项目扩展（如 AI 辅助 Web 应用测试）提供基础。

附带的演示业务只有两个静态页面，用于证明壳的全链路是通的。

> **新会话 / 新成员入口**：先读 [`docs/项目概览.md`](./docs/项目概览.md)——当前状态、文档地图、硬约束、发展路径一文齐全。

![Electron](https://img.shields.io/badge/Electron-42-blue) ![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178c6) ![Vite](https://img.shields.io/badge/Vite-8-646cff)

## 特性

- **三层 IPC 契约**：通道白名单 → args/result 类型映射 → 编译期双向完备性断言（漏写任何一侧直接编译失败），主进程唯一注册点 `defineHandler` 统一做发送方鉴权与错误脱敏；事件发送侧同样受 `EventChannel`/`EventPayloadMap` 类型约束，接收侧推送一律过运行时 guard
- **业务挂载点（双侧配对）**：主进程 `ShellConfig.featureTabs`/`helpNavigation` 配置化（壳不写死业务路由），渲染端 `page-registry` 注册表配对登记页面组件——加页面两处登记，漏一侧即刻暴露
- **安全基线**：渲染沙箱三件套、CSP（dev 响应头 / 生产 `shellbench://` 协议头）、导航钉死、唯一可信入口鉴权、外链协议白名单、凭据加密、出口文本脱敏、原子写
- **表面管理**：混合标签模型（web 标签独占 WebContentsView、内部页走宿主路由）、web 标签专属地址栏行（前进/后退/刷新/输入）、CDP 调试接缝（进程内白名单 + 环境变量门控端口）
- **内嵌终端**：竖栏「终端」点开即新标签——主进程 node-pty 真 shell + 渲染端 xterm 呈现（输出经 `term:data` 推送，关标签/关窗杀进程防孤儿）
- **布局骨架**：左侧 60px 竖栏（配置驱动、Settings 钉底、激活态左缘竖条）+ 顶栏「工作空间」占位 pill（菜单含切换/新建/重命名/删除占位项）+ ⌘ **快速访问**（命令面板式弹框：过滤 + 键盘流 + 分组提示，真实命令动作）——占位数据与组件骨架分离，业务接入只换数据不动组件
- **配置系统**：分区 schema + sanitize 信任边界（净化即迁移）、串行写入、原子落盘
- **商用补齐**：窗口状态持久化（防跨屏跑飞）、splash、托盘（关闭到托盘）、标准菜单（**标题栏自绘入口** + 右键编辑菜单）、electron-updater 状态机（无更新源自动禁用）、自绘窗口按钮、暗色主题
- **仪表台视觉系统**：设计 token 层（石墨蓝 / 信号青 / 琥珀读数）、lucide 线性图标、品牌 Logo（SVG + 程序化 PNG，`npm run icon` 可重新生成）、亮暗双主题
- **可观测**：全局异常捕获 + 滚动日志（`userData/logs/`）、渲染崩溃限次重载

## 快速开始

**每个新终端先设镜像（本网络必做，否则 install/package 随机超时失败）**——
设置与安装/打包必须在**同一窗口**执行，关窗即失效（根因见 `docs/开发规范.md` §9）：

```powershell
# Windows PowerShell
$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR='https://npmmirror.com/mirrors/electron-builder-binaries/'
```

```cmd
:: Windows cmd
set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
set ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/
```

```bash
# Linux / macOS（bash/zsh）
export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
export ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/
```

> 只有 `npm install` 与 `npm run package` 需要镜像；dev/build/test 不下载，无需设置。

```bash
npm install          # Electron 二进制经镜像下载（缓存键随镜像 URL 变化——安装与打包必须用同一镜像，否则缓存 MISS 重下）
npm run dev          # 开发模式（Vite dev server + Electron 热重启）
npm run build        # 类型检查 + 构建渲染端与主进程产物
npm run test:unit    # vitest 单测（168 用例）
npm run test:e2e     # 构建后跑 Playwright e2e 冒烟（独立 userData，不碰真实配置）
npm run package      # 打包 Windows NSIS 安装版 + 便携版（输出到 release/；先设上方镜像）
npm run lint         # ESLint（含壳边界守护规则）
npm run typecheck    # tsc -b（三个 project references）
```

## 目录导读

```
electron-shell-bench/
├── electron/
│   ├── main.ts              # 引导：命名 → userData 覆盖 → 单实例锁 → createShell
│   ├── index.ts             # ★ 业务接入点（主进程侧：handlers / featureTabs / helpNavigation）
│   └── shell/               # ★ 壳核心（零业务依赖，可整目录搬走）
│       ├── ipc/             #   define-handler（唯一注册点）、validate、authorize
│       ├── surface/         #   标签注册表 / WebContentsView 宿主 / 地址归一化 / CDP 接缝
│       ├── protocol.ts      #   shellbench:// 生产托管（CSP 响应头）
│       ├── window.ts        #   窗口创建、揭示兜底、导航钉死、窗口域 IPC
│       ├── settings.ts      #   设置存储（sanitize + 串行写 + 原子落盘）
│       ├── logging.ts / tray.ts / splash.ts / menu.ts / updater.ts / secrets.ts …
├── shared/                  # 双侧编译的契约层（纯类型 + 纯函数 + type guard）
├── src/                     # 渲染端（React 19 + Tailwind）
│   ├── App.tsx              #   壳框架：固定 chrome（两行 + 左竖栏，地址栏行仅 web 标签）+ hash 路由 + 错误边界 + 事件订阅
│   ├── page-registry.ts     #   ★ feature 页注册表（壳框架机制，业务配对登记）
│   ├── features/shell/      #   TabBar、Navbar、Rail、TitlebarPills、TerminalView、WindowControls、状态镜像 store
│   ├── features/settings/   #   设置页（六分类导航 + 控件 + 搜索 catalog，内容在 categories.tsx）
│   └── pages/               #   业务页面 + index.ts 注册入口（渲染端业务接入点）
├── preload.ts               # 极简泛型桥（invoke / on，零通道镜像）
├── e2e/                     # Playwright 冒烟
└── docs/                    # 设计文档、开发规范、架构与移植指南
```

## 移植到新项目（四步）

1. 拷贝 `electron/shell/`、`shared/`、`preload.ts` 到新项目（保持相对结构）
2. 在新项目的 `shared/ipc-channels.ts` + `shared/ipc-map.ts` 登记业务通道（漏一处编译失败），用 `defineHandler` 写实现
3. 在业务入口调用 `createShell({ entry, handlers, featureTabs, helpNavigation, settingsSections, updateFeed })`，渲染端用 `window.shellbench.invoke/on`
4. 加页面两处登记（漏一侧 = 有标签无页面 / 有页面无标签）：`electron/index.ts` 的 `featureTabs` 给标签，`src/pages/index.ts` 的 `registerPage` 给组件

边界由 ESLint `no-restricted-imports`（含 `.ts` 扩展名的正则模式，`eslint-boundary.test.ts` 探针守护）与 `boundary.test.ts` 双重守护：壳目录 import 壳外文件即失败。

## 文档

| 文档 | 内容 |
|---|---|
| [`docs/项目概览.md`](./docs/项目概览.md) | **定位入口**：状态与验证期望、文档地图、硬约束、两条发展路径 |
| [`docs/设计文档.md`](./docs/设计文档.md) | 完整设计、方案比较与决策记录（D1–D6）、P0/P1 范围 |
| [`docs/架构与移植指南.md`](./docs/架构与移植指南.md) | 壳架构详解与移植指南 |
| [`docs/开发规范.md`](./docs/开发规范.md) | 开发规范（目录规则、命名、加业务模块的流程） |
| [`docs/任务清单.md`](./docs/任务清单.md) | P0/P1 进度与变更记录 |

## 环境变量

| 变量 | 作用 |
|---|---|
| `SHELLBENCH_USER_DATA_DIR` | 覆盖 userData 目录（测试隔离；参与单实例锁判定） |
| `SHELLBENCH_CDP_PORT` | 存在时在启动前注入 `remote-debugging-port`（外部 CDP 驱动接缝，默认关闭） |
| `VITE_DEV_SERVER_URL` | dev 模式由 vite-plugin-electron 注入，壳据此选择 dev/prod 入口 |

## 许可

MIT

# -g 模式借鉴备忘（G-PATTERNS）

> 本文件只记录"从 -g 项目学到的思想与出处"，**不粘贴任何代码**。
> 实现全部按本项目需求独立编写（设计文档 §3 C1 独立重构建约束）。
> 参考项目位置：`C:\Users\admin\Desktop\marudesk-master-g\marudesk`

## 架构模式

| 模式 | -g 中的出处 | 我们如何落地（差异点） |
|---|---|---|
| IPC 三层契约：通道白名单 → args/result 映射 → `Expect<T>` 双向完备性断言 | `shared/ipc-channels.ts`、`shared/ipc-map.ts`、`shared/ipc.ts` | 自建同构三层；通道集合更小（4 个），断言拆成 IpcMap + EventMap 两组 |
| 唯一注册点 `defineHandler`：sender 鉴权 + 错误前缀 + 脱敏一站收口 | `electron/ipc/define-handler.ts` | 自建；错误前缀用 `shellbench:通道`；鉴权逻辑拆到独立可单测的 `authorize.ts` |
| preload 极��泛型桥（只有 invoke/on，零通道镜像） | `electron/preload.ts` | 同思路；桥名 `window.shellbench` |
| 单一可信 entryUrl + fail-open→fail-closed 时序 | `setTrustedEntryUrl` 相关逻辑 | 自建；比对 origin+pathname，file/自定义协议同样适用（单测覆盖） |
| 状态镜像：主进程权威 + revision 推送 + 渲染端只跟随 | `workspace-registry.ts` 的 push 模式 | P0 以 settings:changed 单事件落地，P1 标签页沿用 |
| 配置"净化即迁移"（sanitize 而非版本化 migration） | `shared/settings.ts` 的 coerce 风格 | 自建 5 个 coerce 原语 + 分区 schema；含 auto→system 等遗留值改写示例 |
| 原子写（随机 tmp + rename）+ 启动清扫崩溃残骸 | `fs-safe.ts` 的 atomicWriteFile 思想 | 自建 `fs-safe.ts`，wx 排他创建 + 0o600 |
| 写入串行化（Promise chain 防互相覆盖） | `settings.ts` 的 writeChain 思想 | 自建 writeChain，patch 即入队 |
| 窗口揭示三路兜底（ready-to-show / 超时 / load 完成，幂等 + 自愈断言） | `main.ts` reveal 逻辑（源自其 v0.2.0 死锁教训） | 自建同思路，超时 10s + 1s 后再断言可见性 |
| 渲染崩溃 → 记录 + 有限次重载 | `tabs.ts` 的 render-process-gone 处理 | 简化版：全局 1 次重载上限（-g 是隐藏视图换 recovery 卡片，我们无此 UI） |
| 混合标签页模型（web tab 才有 WebContentsView，内部页是宿主路由） | `browser/tabs.ts` + 渲染端 overlay 布局 | 决议 D1，P1 实现 |
| CDP 双机制（进程内 debugger + 环境变量门控的外部端口） | `browser/cdp.ts` + `agent/embedded-browser.ts` 的 appendSwitch | 决议 D3；开关改由 `SHELLBENCH_CDP_PORT` 门控，默认关 |
| electron-updater 集成（createRequire 绕 ESM 单文件、状态判别联合、packaged-only） | `electron/updater.ts` 的结构思想 | 决议 D4；多加"无 feed 恒 disabled"分支，feed 经 createShell 注入 |
| dev 多入口重启竞态的串行化（startup 排队） | `vite.config.ts` 的 queueElectronStart | 自建 5 行版本（无其历史包袱：无 preload reload、无 EPIPE 重试） |
| 单实例锁输者零 setup 直接退出 | `main.ts` 注释中记载的双实例踩踏教训 | 同语义，自建 |

## 安全模式

| 模式 | -g 中的出处 | 我们如何落地 |
|---|---|---|
| CSP 经响应头注入而非 meta 标签 | `main.ts` applyHostContentSecurityPolicy | **实测改道（决议 D6）**：file:// 下 onHeadersReceived 不触发 → 生产改用 `shellbench://` 自定义协议在响应头带 CSP；dev 仍走 onHeadersReceived |
| 外链打开协议白名单 | `safe-open.ts` 的存在性 | 自建 4 协议白名单（https/http/mailto/tel） |
| 导航钉死（同 origin 同 pathname） | `host-navigation.ts` 思想 | 自建 `sameDocument`，配合 hash 路由（决议 D2） |
| 出口文本脱敏（错误消息是泄密面） | `shared/scrub.ts` 的存在性 | 自建 7 类规则，全部有界量词 |
| 凭据 safeStorage + 拒绝明文 | `secrets.ts` 思想 | P1 实现（P0 无凭据流程） |

## 工程实践

| 实践 | -g 中的出处 | 我们如何落地 |
|---|---|---|
| tsconfig 三配置 project references（app/electron/node 分治） | `tsconfig*.json` | 同结构；electron 侧 strict |
| shared/ 同时被两侧引用 = 契约各自编译校验 | `shared/` 的定位 | 同思路；import 显式 `.ts` 扩展名 |
| 纯函数与 I/O 分层以便直测（如 window-state-core） | `window-state-core.ts` 分层思想 | P0 的 coerce/scrub/settings 均为纯函数；window-state 为 P1 |
| 业务文件紧邻 `.test.ts` | 全仓约定 | 同约定（vitest） |
| Electron 主进程逻辑可无头验证的意识 | `*.harness.ts` 家族 | 本期用"纯函数拆分 + 边界守护测试"替代 harness 重型方案（设计裁剪） |

## 明确没有采纳的 -g 模式（及原因）

- **profile 热切换 / app.setPath 重定向体系**——本期单 profile；仅保留 `SHELLBENCH_USER_DATA_DIR` 环境变量覆盖（e2e 隔离需要）
- **协议族（plugin://、maru:// 内部页）**——本期只有一个托管协议
- **窗口自绘标题栏的关闭到托盘行为**——托盘是 P1 设置项
- **harness 测试框架（run-harnesses.mjs 等）**——设计裁剪：壳逻辑已拆成可单测纯函数，e2e 兜底

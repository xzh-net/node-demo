# ShellBench 架构与移植指南

面向"要把壳搬到新项目"的开发者。设计决策的完整推演见 `设计文档.md`（D1–D6），本文只讲**现在的结构怎么运作**。

## 1. 分层

```
业务（electron/index.ts + src/pages + 业务通道）
   │  createShell(config) 注入：handlers / settingsSections / capabilities / updateFeed
   ▼
壳（electron/shell/** + shared/** + preload.ts）        ← 可整目录移植
   │  只依赖：electron、node 内置模块、shared/
   ▼
平台（Electron / Vite / electron-builder）
```

**铁律**：`electron/shell/` 内不允许 import 壳外文件（`shared/` 除外）。两道守护：

- ESLint `no-restricted-imports`（第一道，指向具体业务文件的模式）
- `electron/shell/boundary.test.ts`（第二道，递归解析所有相对 import 并断言落点）

## 2. 启动时序（必须严格）

```
main.ts
  1. app.setName('ShellBench')            # userData 默认路径由 name 推导，先定名
  2. SHELLBENCH_USER_DATA_DIR → setPath    # 在取单实例锁之前（锁按路径判定）
  3. requestSingleInstanceLock()           # 输者零 setup 直接 quit
  4. createShell(config)
       ├─ ready 前：initLogging → CDP 端口开关（D3）→ registerBundleScheme（D6，特权 scheme 必须 ready 前）
       ├─ ready 前：IPC 注册（壳内置 → 业务 handlers，重复通道启动即抛错）
       └─ whenReady → start()
            CSP 注入（仅 dev）→ store.load → loadWindowState → 菜单 → splash
            → createMainWindow（固定可信入口、reveal 三路兜底、关闭 splash）
            → TabHost 接线（resize 重排、close 拦截）→ 托盘同步 → updater.start
```

## 3. IPC 三层契约

| 层 | 文件 | 职责 |
|---|---|---|
| 1 通道白名单 | `shared/ipc-channels.ts` | 分域常量 → 派生 `InvokeChannel` 联合类型 + 运行时 `INVOKE_CHANNELS`（preload allowlist 用） |
| 2 类型映射 | `shared/ipc-map.ts` | `IpcMap`（invoke 的 args/result）+ `EventPayloadMap`（推送事件载荷） |
| 3 完备性断言 | `shared/ipc.ts` | `Expect<T>` 双向条件类型——两侧条目不一致**编译期**报错 |

运行时链路：

```
渲染端  window.shellbench.invoke('tabs:open', args)   ← preload 泛型桥（白名单兜底）
          │ ipcRenderer.invoke
主进程  defineHandler('tabs:open', handler)           ← 唯一注册点
          ├ isAuthorizedSender(event.senderFrame.url)  ← 唯一可信入口，fail-closed
          ├ handler(args, event)                       ← 类型已对齐 IpcMap
          └ catch → toScrubbedMessage（脱敏）+ 'shellbench:通道:' 前缀 → 抛回渲染端
```

**加一个业务通道的固定动作**（漏任何一步 = 编译失败）：
1. `shared/ipc-channels.ts` 的 `CHANNELS` 登记通道名
2. `shared/ipc-map.ts` 的 `IpcMap` 写 `{ args, result }`
3. `electron/index.ts` 的 `handlers` 里给实现（或在壳外用 `defineHandler` 注册）
4. 渲染端直接 `invoke('域名:动作', ...)`，类型自动推导

## 4. 状态镜像（单向数据流）

**主进程是权威，渲染端只镜像**：

- 主进程每次变更 → `revision++` → 推整包快照（`tabs:state` / `settings:changed` / `window:maximize-state` / `update:status-changed`）
- 渲染端 zustand store 只存最新快照（`revision` 丢弃乱序旧包）+ 薄 action（invoke 后**等推送回填**，不自己猜状态）
- 高频流经 `coalesce.ts` 合并到微任务（每批只带最后一次参数）

例外：feature 标签 ↔ hash 路由的双向同步在渲染端收敛（App.tsx 的 sync A/B 两个 effect，注释详述）。

## 5. 安全模型

| 面 | 机制 | 位置 |
|---|---|---|
| 渲染隔离 | `contextIsolation + sandbox + nodeIntegration:false`；preload 只有 invoke/on | window.ts / preload.ts |
| 入口信任 | 单一可信 entryUrl，invoke 时比对 origin+pathname（hash 放行） | ipc/authorize.ts |
| CSP | dev：onHeadersReceived（**仅 dev origin 的响应**，不碰第三方）；生产：`shellbench://` 协议响应头（file:// 下钩子不触发——D6 实测结论） | window.ts / protocol.ts |
| 导航 | `will-navigate` 只放行同 origin 同 pathname；页面切换走 hash 路由 | window.ts |
| 外链 | `openExternalSafely` 协议白名单（http/https/mailto/tel），窗口打开与导航拦截统一走它 | safe-open.ts |
| web 标签 | 独立 WebContentsView：无 preload、无 bridge，拿不到任何 IPC；开新窗走白名单 | surface/tab-host.ts |
| 出口脱敏 | IPC 错误一律 `toScrubbedMessage`（JWT/密钥/私钥/Bearer…7 类规则） | shared/scrub.ts |
| 路径安全 | 原子写（wx + 随机 tmp + rename）、协议路径穿越拦截（归一化 + 前缀断言） | fs-safe.ts / protocol.ts |
| 凭据 | safeStorage 加密，加密不可用**拒绝落盘**（secrets.ts，业务接入时用） | secrets.ts |

## 6. 标签体系（决议 D1 混合模型）

```
TabRegistry（主进程，纯数据可单测）
  ├ feature 标签：home/about/settings —— 不可关，payload 是 route（hash）
  └ web 标签：受 maxTabs 约束，payload 是 url/导航态
        │ snapshot 推送
TabHost（主进程，WebContentsView 池）
  ├ 激活是 web → 视图可见、铺在 chrome（108px）之下
  └ 激活是 feature → 全部隐藏，渲染端路由页可见
        │ 导航/标题/加载事件回灌
registry.update → 推送 → 渲染端镜像
```

地址输入的唯一规则源是 `surface/browser-nav.ts`（纯函数）：scheme 白名单、裸域名补协议、本地地址补 http、其余当搜索词。

## 7. 移植清单

拷走这些 = 完整壳：

```
electron/shell/**          （含 surface/、ipc/）
shared/**
preload.ts
```

然后在新项目：

1. 建 `electron/main.ts`（照抄本文 §2 的时序）与 `electron/index.ts`（`createShell` 配置）
2. 渲染端接 `window.shellbench`（全局类型从 `src/types/global.d.ts` 抄）
3. 按需调整：`CHROME_HEIGHT`（若改 chrome 行数/高度）、`protocol.ts` 的 CSP 指令、`CHANNELS` 域
4. 拷 `vite.config.ts` 的双入口骨架（main ESM / preload CJS / external 列表）
5. 跑 `boundary.test.ts` 思路的边界测试守住分层

**不需要**搬的：`src/pages`（演示页）、`e2e/`（可改写）、`electron/index.ts`（业务位）。

## 8. 已知边界与取舍

- **单窗口**：无通用多窗口管理器（设计如此）；web 表面全在主窗口内
- **更新器**：需配置 `updateFeed` + electron-builder `publish` 才会真正联网；否则恒 `disabled`
- **主题**：`appearance.theme` 驱动 `<html class="dark">`（Tailwind class 策略），业务 UI 需自带 `dark:` 变体
- **CDP**：进程内会话已实现但未接 IPC（等 AI 测试业务登记通道）；外部驱动用 `SHELLBENCH_CDP_PORT`
- **日志**：单文件 2MB×3 轮转，本地不脱敏（脱敏只在 IPC 出口）；无上传

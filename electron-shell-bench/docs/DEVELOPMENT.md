# ShellBench 开发规范

## 1. 目录与边界

| 目录 | 允许包含 | 禁止 |
|---|---|---|
| `electron/shell/` | 壳实现；只 import `shell/` 内部、`shared/`、electron、node 内置 | 任何业务文件（`electron/index.ts`）、`src/**` |
| `electron/index.ts` | 业务配置（`createShell` 入口） | 壳实现逻辑 |
| `shared/` | 纯类型、纯函数、type guard（零依赖，node/浏览器两侧通用） | electron、node:fs 等任何 I/O |
| `src/` | 渲染端 UI 与镜像 store | 直接碰 IPC 细节（一律经 `window.shellbench`） |
| `preload.ts` | 泛型桥两个方法 | 任何通道硬编码、任何业务语义 |

守护机制：ESLint `no-restricted-imports`（第一道）+ `electron/shell/boundary.test.ts`（第二道，CI 必跑）。**绕过 `defineHandler` 直接 `ipcMain.handle` 视为违规。**

## 2. 命名

- 产品名 **ShellBench**、appId `com.shellbench.app`、npm 包 `electron-shell-bench`
- 全局桥 `window.shellbench`；错误前缀 `shellbench:`；日志 scope 用小写模块名（`window`、`settings`、`updater`）
- 环境变量一律 `SHELLBENCH_*`；协议 `shellbench://`
- 文件：kebab-case（`tab-registry.ts`）；类型 PascalCase；常量 UPPER_SNAKE
- **命名体系固定**：一律使用 ShellBench 系命名（见 `设计文档.md` §3 命名表），不引入任何外部品牌痕迹

## 3. TypeScript

- electron 侧 `strict: true`；全项目 `verbatimModuleSyntax` + `erasableSyntaxOnly`
  - → 禁止构造函数参数属性（`constructor(private x)`），必须写成字段 + 赋值
  - → 类型导入一律 `import type`
- 相对导入**显式 `.ts`/`.tsx` 扩展名**（配合 `allowImportingTsExtensions`）
- 新增联合类型（设置枚举、标签 kind、更新状态…）**必须配 type guard**（`isXxx`），用于一切来自磁盘/IPC 的数据

## 4. IPC 开发流程

1. `shared/ipc-channels.ts` 登记通道（分域）
2. `shared/ipc-map.ts` 写 args/result 映射
3. 主进程用 `defineHandler('域:动作', handler)` 注册；入参用 `ipc/validate.ts` 校验
4. 渲染端 `window.shellbench.invoke('域:动作', ...)`，事件订阅用 `.on`（返回退订函数）
5. 错误直接 `throw new Error('...')`——前缀与脱敏由 defineHandler 统一处理，**不要自己 catch 后吞掉**

漏步骤 1/2 任一 = 编译失败（完备性断言），这是预期行为，不是要绕过的问题。

## 5. 状态与数据流

- **主进程权威**：变更 → 落盘（原子写）→ 推整包快照；渲染端镜像 store 只跟随
- 渲染端 action 发起 IPC 后**等推送/返回回填**，不本地乐观改状态
- 高频事件（resize、导航态）用 `coalesce` 合并
- 磁盘数据一律先过 sanitize/coerce 再使用（信任边界），坏数据回落默认值并记日志，**不抛错阻塞启动**

## 6. 设置开发流程

1. `shared/settings.ts`：`AppSettings` 加分区字段 + `DEFAULT_SETTINGS` + `sanitizeSettings` 逐字段 coerce（顺手写遗留值迁移）
2. `SHELL_SECTIONS` 登记分区（{ id, label }）
3. `src/features/settings/controls.tsx` 用对应控件（text/number/bool/enum/shortcut 五种）
4. `src/features/settings/settingsCatalog.ts` 登记搜索条目（**新控件必须登记**，否则搜不到）
5. 单测：`shared/settings.test.ts` 补 sanitize/merge 用例
6. 涉及快捷键的设置：先查 `shared/shortcuts.ts` 的 `RESERVED_SHORTCUTS`（壳保留键位，如 devtools 的 F12 / Ctrl+Shift+I），UI 录制拒绝 + sanitize 兜底回落，两层都要

## 7. 测试

| 层 | 工具 | 要求 |
|---|---|---|
| 纯函数（coerce/sanitize/归一化/状态机/注册表） | vitest，`.test.ts` 紧邻源码 | 新增纯逻辑必须带测试 |
| 壳边界 | `boundary.test.ts` | 不许删 |
| 端到端 | Playwright（`e2e/smoke.spec.ts`） | 独立 userData（`SHELLBENCH_USER_DATA_DIR`）；**等主窗口要按 `shellbench://` URL 找，splash 会抢先** |

命令：`npm run test:unit` / `npm run test:e2e`（先 build）/ `npm run lint` / `npm run typecheck`。

提交前跑全链：

```bash
npx tsc -b && npx eslint . && npx vitest run && npm run build && npx playwright test
```

## 8. Git 提交

- 约定式风格，类型前缀：`feat(shell):` `fix(ipc):` `docs:` `test(e2e):` `chore(build):`
- 一个提交一件事；涉及契约变更（channels/ipc-map）时提交信息注明"契约同步"
- 设计决策变更必须同步更新 `docs/设计文档.md`（追加 Dx 决议，不改写历史）

## 9. 常见坑（实测记录）

- `file://` 下 `onHeadersReceived` **不触发**——生产 CSP 必须走 `shellbench://` 协议头（D6）
- dev 端口被占会自动让位（5174…）——CSP 的 `connect-src` 必须从 `VITE_DEV_SERVER_URL` 动态推导
- 单实例锁按 **setName 之后、setPath 之后** 的 userData 判定——环境变量覆盖必须在取锁前
- Electron 二进制/electron-builder 工具下载走 npmmirror（`ELECTRON_MIRROR`、`ELECTRON_BUILDER_BINARIES_MIRROR`）
- 菜单加速器会抢走渲染端 keydown——应用级快捷键（Ctrl+T）不进菜单，在渲染端处理
- devtools 快捷键只在 dev 生效：F12 走渲染端 keydown → `app:toggle-devtools`（合成键盘事件到不了 `before-input-event`，只有渲染端路径可被 e2e 验证），Ctrl+Shift+I 走菜单 role（生产版菜单摘除该条 = 零占用）；保留键在 `RESERVED_SHORTCUTS` 登记并在录制时拒绝
- splash 会先于主窗口出现——e2e 的 `firstWindow()` 不可用
- **e2e 关窗类断言的竞态**：`waitForMainWindow` 在 URL 提交时即返回，早于主进程启动日志落盘——必须先轮询日志文件存在再关窗，否则进程赶在首次 `appendFile` 前退出，断言对象缺失（实测间歇性 pending）
- **dev 白屏 + vite 日志 `EPERM: rename '.vite\deps_temp_*'`**：上轮 dev 被强杀留下损坏/锁定的依赖优化缓存——停净进程（按命令行含项目路径过滤）→ 删 `node_modules/.vite` → 重启即愈；判断依据是 `_metadata.json` 能否 200
- **无边框窗口渲染不出原生菜单栏**（`setMenuBarVisibility(true)` 也无效，Electron/Win 平台行为，截图实测）——菜单只作加速器载体：devtools 入口 = F12 / Ctrl+Shift+I / 右键编辑菜单（决议：方案 A 保持现状；若将来要"看得见的菜单"走标题栏自绘 + `Menu.popup`，VS Code 模式）

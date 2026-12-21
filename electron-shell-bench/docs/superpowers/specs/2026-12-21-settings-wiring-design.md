# 设置接线批次 · 设计文档（2026-12-21）

> 状态：待用户批准 + builder check。批准后按 superpowers:writing-plans 出实施计划。
> 实施完成后在 `docs/设计文档.md` 追加 D-record、`docs/任务清单.md` 追加变更记录。

## 1. 意图与为什么

设置页约半数字段是占位（本地 state、不发 IPC），用户已裁定本批**把除编辑器/i18n 之外的占位全部接成真实功能**，并清理重复/无效入口。目标：设置页上每个可见控件要么真实生效、要么（编辑器/语言）明确保留占位——不留"看起来能用其实没接"的陷阱项。

## 2. 目标 / 非目标 / 反目标

**目标（本批范围）**
1. 移除：应用-搜索引擎选项、关于-检查更新行、关于-重置设置行（并入数据与存储）
2. 接线：界面缩放、界面字体、主题调色板、强调色（外观）；终端字体/字号/默认 shell（终端）；恢复上次标签、数据文件夹、重置设置（数据与存储）
3. 编辑器分类**保持占位**（用户裁定选1）；语言 i18n **单独批次**（用户裁定）

**非目标**（设计文档 §2 非目标继续有效）：更新通道/feed、书签/下载/查找等浏览器用户功能、AI 执行器接缝、工作空间（保持占位）、`term:data` IPC 合流（D16 暂存项）。

**反目标**：绕过 `defineHandler` 新通道；硬编码色值（色板必须走 token/CSS 变量单一来源）；占位字段悄悄写进 schema 却无消费者；破坏 TDD（先写测试）。

## 3. 约束

- TDD 每项：RED → GREEN → 全链（`tsc && eslint && vitest && test:e2e`）；计数同步 README/项目概览
- 新 IPC 一律进 `shared/ipc-channels.ts` + `ipc-map.ts`（编译期完整性）+ `defineHandler`
- 设置 schema 变更走 `sanitizeSettings`（信任边界），新字段给默认值 → **无需版本迁移**（不 bump SETTINGS_VERSION）
- 占位约定不变：未接线字段 `title="占位，待业务接入"`、本地 state
- 提交信息 `feat(shell):`/`fix(shell):` 中文风格，禁 `——`

## 4. 已决策（用户裁定，照办）

| 决策 | 结论 |
|---|---|
| 两个重置合并 | **方案 A**：并入「数据与存储」，关于页删除该行 |
| 关于-检查更新 | **整行移除**（连同 catalog 条目；"更新通道"随 feed 另行立项） |
| 编辑器分类 | **保留占位**，本批不动 |
| 语言 i18n | **单独批次**（量级 ≈ 本批其余总和） |
| 工作空间 | 保持占位（不进本批） |
| 搜索引擎选项 | **移除**（地址栏搜索行为不变：`browser-nav.ts` 仍硬编码 Bing——设置只是不再提供假选项） |

## 5. 方案选型（备选与取舍）

### 5.1 界面缩放与视图菜单的同步
- **A（选定）：settings.zoom 单一事实源**——菜单 zoom 项从 `role: zoomIn/Out/resetZoom` 改为**自定义项**（加速器原样保留，含隐藏重复项），click → `store.patch({appearance:{zoom}})`；主进程在 settings 变化后 `mainWindow.webContents.setZoomFactor(zoom/100)`；设置步进器走既有 `settings:update`。所有入口汇入同一 store，无漂移。
  - 连带：smoke 的 `viewAccels` 断言按 `role=accelerator` 拼串 → 改按 **label/accelerator** 断言（三组加速器回归锁保留）。
- B：保留原生 role，设置只在启动时应用 → 菜单与设置显示漂移，拒绝。
- C：设置只调 zoom 不持久化 → 用户重启丢失，拒绝。

### 5.2 调色板 / 强调色机制
- **A（选定）：CSS 变量 + data 属性**——`index.css` 把表面与主色 token 改为变量（`--mist`、`--graphite-*`、`--signal-*`），`tailwind.config` 对应色值指向 `var(...)`；`[data-palette="…"]` / `[data-accent="…"]` 覆盖变量表（亮暗两套值）。渲染端按 settings 打到 `<html>`。
- B：JS 动态换 tailwind 类 → 类名散落，拒绝。
- C：每套色板整份 CSS 主题文件 → 与现有 dark 机制正交爆炸，拒绝。
- **v1 选项**：palette = 石墨蓝(默认)/中性灰/暖沙；accent = 信号青(默认)/靛蓝/玫瑰。各 3 个，值全部落在 CSS 变量表（无组件内硬编码）。

### 5.3 会话恢复的存储
- **A（选定）：独立 `session.json`**（仿 `window-state.ts` 原子写）——`{tabs:[{url}], activeUrl}` 只存 web 标签 URL；设置项 `browser.restoreTabs`（默认 **false**）关闭时不写不读。
- B：塞进设置文件 → 状态与偏好混存，拒绝。
- C：内存不落盘 → 重启无效，等于没接，拒绝。
- 恢复时机：注册表初始化后、首次快照推送前（UI 开机即见）；恢复走 `create()` 逐个开（受 maxTabs 夹紧、仅 http/https）；feature/终端标签不持久化（本来就是固定种子/短生命周期）。保存：注册表每次 publish 后 500ms 合并写（仅 restoreTabs=true）。

### 5.4 重置的确认交互
- **A（选定）：行内两步确认**——首次点击按钮变「再次点击确认」（3 秒后还原），第二次执行 `settings:reset`。e2e 可测（纯 DOM）、不阻塞。
- B：`window.confirm` 原生弹窗 → Electron 原生对话框**e2e 无法自动关闭**（会挂测试），拒绝。
- C：无确认直接重置 → 破坏性操作无门槛，拒绝。

### 5.5 重置通道
- **A（选定）：新通道 `settings:reset`**（`args:[] → SettingsPayload`）——`SettingsStore.reset()`：`data = DEFAULT_SETTINGS` → 排队落盘 → 走既有 `settings:changed` 广播，全 UI 即时回默认。语义：**只重置设置文件**，不动标签/窗口位置/userData 数据文件。

## 6. 逐项设计（the how）

### 6.0 schema 变更（`shared/settings.ts`）
```ts
appearance: { theme, palette: 'graphite'|'neutral'|'sand', accent: 'signal'|'indigo'|'rose',
              zoom: number /*50–200 clamp*/, uiFont: string /*''=系统默认*/ }
terminal:   { fontSize: number /*8–32, 默认13*/, fontFamily: string /*''=内置栈*/, shell: string /*''=自动*/ }
browser:    { homepage, maxTabs, restoreTabs: boolean /*默认false*/ }
```
sanitize 新字段：枚举回落、`clampNumber`、`asBool`——各配单测意图锁。SettingsPatch 分区同步扩展。

### 6.1 移除项
- `categories.tsx`：删应用-搜索引擎 `EnumControl` + `engine` state；删关于-检查更新、关于-重置设置两个 `ActionRow`
- `settingsCatalog.ts`：删「搜索引擎」「检查更新」条目；`settingsCatalog.test.ts` 的 required 列表**同步删「检查更新」**（D16 断言随控件退役）
- 审计 e2e：grep 检查更新/搜索引擎 断言，随删

### 6.2 外观
| 控件 | 接线 |
|---|---|
| 主题调色板 | settings.palette → `<html data-palette>`；CSS 变量表 3 套 × 亮暗 |
| 强调色 | settings.accent → `<html data-accent>`；signal 色阶 3 套 × 亮暗 |
| 界面缩放 | 见 §5.1；`onSettings` 回调主进程 setZoomFactor；步进器 50–200 |
| 界面字体 | settings.uiFont → `<html style="--ui-font">`（`''` 移除内联样式回退系统）；UI 沿用占位下拉改真实 select（系统默认/Segoe UI/Microsoft YaHei UI/PingFang SC） |
| 语言 | **保持占位**（i18n 批次） |

### 6.3 终端
- `TerminalView`：订阅 settings → `term.options.fontFamily/fontSize` 热更新（同 theme 的 keep-alive 模式，空串回退内置值）
- `TerminalManager.spawn`：`shell = settings.terminal.shell || ComSpec || 平台回退`（读 store 注入 deps）；spawn 包 try/catch → `term:spawn` 拒绝 → 渲染端 `reportIpcError`（现在失败是静默空白，顺手补反馈）
- 设置 UI 三项转真实（数值步进/文本输入走既有 `update`）

### 6.4 数据与存储
| 控件 | 接线 |
|---|---|
| 恢复上次标签 | §5.3：`browser.restoreTabs` + `session-state.ts` + 启动恢复 + 500ms 合并保存 |
| 数据文件夹 | 新通道 `app:open-user-data` → `shell.openPath(userData)` → `{ok, error?}`；失败 `reportIpcError` |
| 重置设置 | §5.4/§5.5：两步确认 + `settings:reset` |

### 6.5 关于
只剩：版本/运行时七行（已真实）+ 安全说明。**无占位按钮**。

### 6.6 菜单（连带）
`menu.ts` 视图菜单：放大/缩小/恢复默认改自定义项（`options.onZoomDelta(delta)` 接 createShell → store.patch）；隐藏加速器项同样改自定义（保持 `CommandOrControl+=`/`numadd`/`numsub` 三组）。

## 7. 测试计划（TDD 锚点）

- **单测**：sanitize 新字段（枚举/clamp/bool/默认）、`session-state` 纯函数（parse/序列化/URL 过滤/maxTabs 夹紧）、shell 回退解析、`settings:reset` 后 store 形状
- **e2e**：
  1. 缩放：`settings:update zoom:125` → `webContents.getZoomFactor≈1.25`；菜单放大 → settings 回读 135（同步锁）
  2. 调色板/强调色：update → `html[data-palette]` + `--mist` computed 变值
  3. 终端字体：update fontFamily → `.xterm` computed font-family 变
  4. 重置：改多项 → 两步点击 → 全回默认
  5. 会话恢复：开 web 标签（自起 HTTP 服务）→ 关 app → 同 userData 重启 → 标签在
  6. 数据文件夹：invoke 返回 `ok:true`（测试机短暂弹资源管理器，可接受）
  7. 移除回归：设置搜索「搜索引擎/检查更新」→ 无结果
- 计数更新：README/项目概览（当前 144 单测 / 8 e2e，完成后按实数回填）

## 8. 留给实施者的

- 各 e2e 断言的具体 locator 与轮询参数
- CSS 变量表的具体色值（palette/accent 每套 亮/暗 × 全 token——从现有 graphite/mist/signal 派生，保持"仪表台"调性）
- 菜单自定义 zoom 项与 e2e `viewAccels` 断言的最终形态
- 分几个提交（建议：schema+sanitize / 移除项 / 外观 / 终端 / 数据与存储 / 菜单连带——每批全链绿再进）
- D-record（D18）与任务清单回填

## 9. 评审裁定（builder check 2026-12-21 回填）

评审 8 问分拣——6 项按规范裁定（执行者照此实施），2 项提交用户（§9.3）。

### 9.1 已答 / 已在过程中解决
- **范围**：续作既有计划与提交（Task 1–2 已入库），评审看到的 RED 文件即 Task 3 进行中产物。
- **§7.7 搜索断言措辞修正**：「设置搜索『检查更新』无结果」改为**无精确同名条目**——子串命中「自动检查更新」（真实开关）是正确行为，已按此实现并提交。

### 9.2 执行者裁定（Ruling，实施照办）
1. **缩放 × 视图布局（评审 Q2，最大技术缺口）**：`界面缩放` 作用于宿主渲染层后 chrome 的 DIP 尺寸随 zoomFactor 缩放，而 `computeViewBounds` 用固定常量（72/108/60）→ 非 100% 时网页视图与 chrome/竖栏错位。**裁定：bounds 按 zoomFactor 缩放**（top = 108×zoom、left = 60×zoom，宽高相应），zoom 变更后主进程 `relayout()`，`computeViewBounds` 纯函数加 zoom 参数与单测——界面缩放"正确可用"是合理用户预期，spec 静默不豁免。**并入 Task 5**。
2. **Ctrl+= 语义（评审 Q3）**：spec §6.2 明确 zoom 只作用于宿主、§2 明确网页缩放属非目标 → **宿主单源**；但这是对现役 role 行为（网页激活时缩放页面）的可见变更，**提交用户确认（§9.3）**。
3. **会话恢复视图时机（评审 Q5）**：恢复走 `registry.create` 不建视图、`TabHost.show` 无视图早退 → **裁定：仅对恢复后激活的 web 标签急切 `ensureView`**（其余随激活懒建，与正常开标签一致）；e2e 加强为断言**地址栏 input 显示恢复 URL**（可见内容代理），不只 `tabs:get`。
4. **会话保存三缺口（评审 Q6）**：(a) `before-quit` **冲刷** 500ms debounce（仿 window-state）；(b) `restoreTabs` **打开时立即存一次**当前会话；(c) 关闭时**清除** session.json（重开从当下重新积累）——三点全部纳入 Task 9。
5. **terminal.shell 语义（评审 Q7）**：**裁定为 argv 风格**——空格分隔、双引号包含空格路径（`"C:\Program Files\...\pwsh.exe" -NoLogo`），`resolveShell` 拆分后 `ptySpawn(cmd, args)`，单测覆盖带参/带引号路径/纯路径；**仅影响新 spawn**（运行中 pty 不换 shell），设置 hint 同步说明。
6. **activeUrl（评审 Q8）**：按 spec §5.3 落地为 **{urls, activeUrl?}，且仅当退出时激活的是 web 标签才持久化 activeUrl**（feature/终端激活退出 → 省略 → 启动默认激活恢复出的第一个 web 或 home）；`sanitizeSession` 校验 activeUrl ∈ urls。

### 9.3 提交用户（已答复 2026-12-21）
- **评审 Q4 → 用户裁定：共享 `shared/palette.ts` 模块作为色值唯一来源**——渲染端 CSS 变量与主进程（BrowserWindow / tab-host 视图底色）都从它取，加一致性测试防漂移；Task 7 按此扩容（index.css 静态表改为由模块驱动/校验）。
- **评审 Q3 → 用户确认：Ctrl+= 只缩放界面**（宿主单源，与设置同源）；网页缩放维持非目标不再提供。

# 浏览器功能区 + 新标签历史 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 空白新标签显示持久化「最近」历史面板；地址栏右侧加历史按钮与 `...` 核心集菜单；快捷访问加「打开历史」。

**Architecture:** 数据唯一来源 `electron/shell/history.ts`（HistoryStore：内存态+debounce 写+关窗同步冲刷）；空白标签=视图隐藏但照常创建（导航拿到 url 自动显示，导航链路零改动）；两个下拉用渲染端模式（工作空间菜单同款 useOccluder，偏离 maru 原生菜单的理由见 spec）；`browser:reload` 扩展可选 `{hard}`。

**Tech Stack:** Electron + React + Tailwind + zustand + vitest/Playwright（同既有）。

**Spec:** `docs/superpowers/specs/2026-12-21-browser-toolbar-history-design.md`（范围=核心集，用户拍板）

## Global Constraints

- TDD：先失败测试；全链 `npx tsc -b && npx eslint . && npx vitest run && npm run test:e2e` 绿（`electron-shell-bench/` 下）
- IPC 三件套（channels/ipc-map/defineHandler）；色值/样式走 token；不碰既有非目标裁定（查找/网页缩放/下载/截图/音频）
- 复制链接 e2e **必须用 addInitScript 打桩 `navigator.clipboard`**（机器剪贴板卡死的既往教训，禁真实剪贴板断言）
- 提交 `feat(shell):` 中文、禁 `——`；计数回填 README/概览；D20 入档

## Review Focus

1. **空白标签视图隐藏的时序**：导航成功 → `did-navigate` → registry.url → sync 显示（e2e 断言导航后页面可见/地址栏有值）；`about:blank` 回灌经 `displayUrl` 映射为 undefined 永不显示；隐藏期 `ensureView`/F12/输入不回归（复用既有 e2e）
2. **历史污染面**：`shellbench://` 内部页与 `about:blank` 不入史、同 URL 反复访问去重移头、上限100、坏值丢弃（Task1 单测逐条锁）
3. **持久化时序**：debounce 500ms + close/before-quit 同步冲刷——e2e 用 close→同目录重启断言"历史仍在"（D18 会话落盘教训同款）
4. **复制链接的环境隔离**：e2e 打桩 clipboard，断言被调用的 URL 而非系统剪贴板内容
5. **下拉遮挡**：两个下拉挂 useOccluder（web 视图可见时让位）——与工作空间菜单同模式，代码审查对照该模式

---

### Task 1: HistoryStore 数据层（纯净化 + 存取）

**Files:**
- Create: `shared/history.ts`（`HistoryEntry` 类型 + `sanitizeHistory` 纯函数）
- Create: `electron/shell/history.ts`（`HistoryStore` 类）
- Test: `shared/history.test.ts`、`electron/shell/history.test.ts`

**Interfaces:**
- Produces:
  - `HistoryEntry = { url: string; title: string; visitedAt: number }`
  - `sanitizeHistory(raw: unknown): HistoryEntry[]`——仅 http/https、按 url 去重（新在前）、上限 100、坏值丢弃、title 缺省 ''
  - `class HistoryStore { constructor(userDataDir: string); async load(): void; record(url: string, title?: string): void; updateTitle(url: string, title: string): void; list(limit: number): HistoryEntry[]; flushSync(): void }`
    - `record`：sanitize 级校验（非 http/https 直接忽略）→ 去重移头 → cap100 → 标脏 → debounce 500ms 异步原子写
    - `flushSync`：清 timer + 同步原子写（临时文件+rename，仿 `saveSessionSync`）
    - `list(limit)`：内存态切片（title 空时回退去 scheme 的 url）

- [ ] **Step 1: 写失败测试**——`shared/history.test.ts`：
```ts
it('仅 http/https、去重移头、上限100、坏值丢弃', () => {
  const entries = sanitizeHistory({ entries: [
    { url: 'https://a.example/', title: 'A', visitedAt: 1 },
    { url: 'javascript:alert(1)' }, { url: 'ftp://x/' }, 42,
    { url: 'http://b.example/', title: 'B', visitedAt: 2 },
    { url: 'https://a.example/', title: 'A2', visitedAt: 3 }, // 旧记录 → 移到头部且标题更新
  ]});
  expect(entries.map(e => e.url)).toEqual(['https://a.example/', 'http://b.example/']);
  expect(entries[0].title).toBe('A2');
  const many = sanitizeHistory({ entries: Array.from({length: 130}, (_, i) => ({ url: `https://h${i}.example/` })) });
  expect(many).toHaveLength(100); // 上限100，保留最新（头部）
  expect(many[0].url).toBe('https://h129.example/');
  expect(sanitizeHistory(null)).toEqual([]);
});
```
`electron/shell/history.test.ts`（临时目录往返）：
```ts
it('record → flushSync → 重新 load 往返；updateTitle 补标题；list 截断', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sb-history-'));
  const store = new HistoryStore(dir);
  await store.load();
  store.record('https://a.example/');
  store.updateTitle('https://a.example/', '页面A');
  store.record('https://b.example/');
  store.flushSync();
  const again = new HistoryStore(dir);
  await again.load();
  expect(again.list(10).map(e => e.title)).toEqual(['页面A', '']);
  expect(again.list(1)).toHaveLength(1);
  expect(store.list(10)).toHaveLength(2); // 内存态
});
```
- [ ] **Step 2: 跑测确认失败**：`npx vitest run shared/history.test.ts electron/shell/history.test.ts` → Expected: FAIL（模块不存在）
- [ ] **Step 3: 实现**——`shared/history.ts` 纯函数（URL 解析白名单 + 去重移头 + cap100）；`electron/shell/history.ts`：内存数组 + `node:fs` 同步写（`writeFileSync`+`renameSync`，临时名 `.tmp` 先 `rmSync force`）+ debounce timer；写文件名 `history.json`
- [ ] **Step 4: 跑测通过** → 两文件全绿
- [ ] **Step 5: Commit** `feat(shell): HistoryStore 数据层（历史净化/去重上限/同步冲刷）`

### Task 2: 记录钩子 + history:list 通道

**Files:**
- Modify: `shared/ipc-channels.ts`（`history: ['history:list']` 分组）
- Modify: `shared/ipc-map.ts`（`HistoryEntry` 类型引入 + `'history:list': { args: [limit?: number]; result: { entries: HistoryEntry[] } }`）
- Modify: `electron/shell/surface/tab-host.ts`（`TabHostDeps` 增 `onHistory?(url: string): void` 与 `onHistoryTitle?(url: string, title: string): void`；`did-navigate` 与 `page-title-updated` 处调用）
- Modify: `electron/shell/index.ts`（构造 HistoryStore、load、接 tab-host deps、`defineHandler('history:list', …)`、close/before-quit 挂 `flushSync`——与 session 冲刷并列）
- Test: `e2e/settings.spec.ts` 或新 spec（list 契约）

**Interfaces:**
- Consumes: Task1 的 `HistoryStore`
- Produces: `history:list` 返回 `{ entries }`；导航自动记录（http/https）

- [ ] **Step 1: 写失败 e2e**（settings.spec 追加）：
```ts
test('history:list 契约：导航后可取到记录', async () => {
  // launch → 自起 HTTP 服务 → browser:navigate → invokeOn(window,'history:list') 
  // → entries[0].url === expectedUrl、visitedAt 为数字、title 为字符串
});
```
- [ ] **Step 2: 跑测确认失败**（通道未登记）
- [ ] **Step 3: 实现**（Step 清单见 Files；tab-host 钩子调用点在既有 `did-navigate`/`page-title-updated` 监听器内追加一行；`index.ts` 冲刷挂 `app.on('before-quit')` 与 `mainWindow.on('close')` 处与 session 并列）
- [ ] **Step 4: 跑测通过** → e2e 绿
- [ ] **Step 5: Commit** `feat(shell): 浏览历史记录接线（did-navigate 钩子 + history:list 契约）`

### Task 3: 空白标签视图隐藏 + 历史面板 + 快捷命令

**Files:**
- Modify: `electron/shell/surface/tab-host.ts`（`sync` 显示条件：`kind==='web' && url !== undefined`）
- Modify: `src/App.tsx`（feature 页可见条件叠加"非空白 web 激活"；内容区条件渲染 `RecentPanel`）
- Create: `src/features/shell/RecentPanel.tsx`（最近面板：挂载取 `history:list(20)`、首字母方块（复用/导出 TabBar `Favicon`）、点击 → store.navigate、空态「暂无浏览记录」）
- Modify: `src/features/shell/TabBar.tsx`（导出 `Favicon`）
- Modify: `src/features/shell/QuickAccess.tsx`（新命令「打开历史」→ openTab() 无参）
- Test: `e2e/settings.spec.ts`（持久化往返主用例）

**Interfaces:**
- Consumes: `history:list`、`tabs:open`（无 url）、store `navigate`
- Produces: `RecentPanel`（激活=空白 web 时渲染）；`TabBar.Favicon` 导出

- [ ] **Step 1: 写失败 e2e**（主用例）：
```ts
test('空白新标签显示历史：导航 → 空白面板 → 点击导航 → 重启仍在', async () => {
  // launch A → 自起服务导航 → 关闭 A（flush）
  // launch B（同目录）→ 开空白标签 → 面板可见含 url 文本 → 点击该条目 → 地址栏变为该 url
  // （持久化由 A 关闭冲刷保证；去重/上限已由单测锁）
});
```
- [ ] **Step 2: 跑测确认失败**（面板不存在/视图未隐藏）
- [ ] **Step 3: 实现**——tab-host sync 条件一行；App 条件（`const blankWeb = activeTab?.kind === 'web' && !activeTab.url`；`renderPage` 可见 = `activeTab?.kind !== 'terminal' && !blankWeb`；`{blankWeb && <RecentPanel />}`）；RecentPanel 按 spec（首字母/导航/空态）；QuickAccess 命令
- [ ] **Step 4: 跑测通过** → e2e 绿（含既有 terminal/smoke 回归——sync 条件变更必须全量）
- [ ] **Step 5: Commit** `feat(shell): 空白新标签历史面板（视图让位 + 点击导航 + 快捷命令）`

### Task 4: 地址栏右侧功能区（历史按钮 + ... 核心集菜单）

**Files:**
- Modify: `shared/ipc-map.ts`（`'browser:reload': { args: [options?: { hard?: boolean }]; result: … }`——先查现契约再扩）
- Modify: `electron/shell/surface/handlers.ts`（reload 读 `options.hard` → `reloadAndIgnoreCache`）
- Modify: `src/features/shell/store.ts`（`reload(hard?: boolean)`；`openTab(url?: string)` 若无参形态先补）
- Modify: `src/features/shell/Navbar.tsx`（右侧两按钮 + 两个下拉：历史12条 / `...`核心集7组；useOccluder + 外点关 + Esc；复制链接走 `navigator.clipboard`（失败 reportIpcError）、复制标签=openTab(url)、devtools=invoke、设置=openFeature、强刷=reload(true)；禁用态按 spec）
- Test: `e2e/settings.spec.ts`（下拉与动作用例）

**Interfaces:**
- Consumes: `history:list(12/6)`、store 四动作、`app:toggle-devtools`、`openFeature`
- Produces: Navbar 右侧功能区；`reload(hard?)`

- [ ] **Step 1: 写失败 e2e**：
```ts
test('地址栏右侧功能区：历史下拉 + ...核心集', async () => {
  // 导航产生历史后：
  // ① 点历史按钮 → 下拉含该 url 条目 → 点击 → 导航
  // ② 点 ... → 断言7项文本（重新加载/强制刷新/复制链接/复制标签页/打开开发者工具/设置 + 最近历史段）
  //    无 URL 时（空白标签）：复制链接/复制标签 disabled
  // ③ 复制链接：addInitScript 打桩 clipboard.writeText 记录调用 → 点击 → 断言桩收到当前 url
  // ④ 复制标签页 → tabs 数量 +1 且 url 相同
  // ⑤ 打开开发者工具 → app:devtools-state open=true（再点一次关）
  // ⑥ 设置 → 设置标签激活
  // ⑦ 强制刷新 → invoke browser:reload {hard:true} 返回 ok（契约）
});
```
- [ ] **Step 2: 跑测确认失败**
- [ ] **Step 3: 实现**（Navbar 两个下拉复用 WorkspacePill 的开关/遮挡模式；菜单项数据结构 `Array<{id,label,disabled?,section?}>` 纯渲染）
- [ ] **Step 4: 跑测通过** → e2e 绿
- [ ] **Step 5: Commit** `feat(shell): 地址栏右侧功能区（历史下拉 + ...核心集菜单）`

### Task 5: 文档与收尾

**Files:** `docs/设计文档.md`（D20）、`docs/任务清单.md`、`README.md`/`docs/项目概览.md`（计数）

- [ ] **Step 1: 全链终跑** → 记录计数
- [ ] **Step 2: D20 + 变更记录 + 计数回填**
- [ ] **Step 3: Commit** `docs(shell): 浏览器功能区与历史 D20 入档与计数回填`
- [ ] **Step 4: `npm run package`** + 打包版抽验（历史面板/下拉）

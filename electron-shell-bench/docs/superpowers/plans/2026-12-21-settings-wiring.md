# 设置接线批次 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把设置页除编辑器/i18n 外的占位控件全部接成真实功能，并移除搜索引擎/检查更新/重复重置入口。

**Architecture:** schema 先行（`shared/settings.ts` 扩展 + sanitize 单测锁形），随后按"移除 → 单点接线（重置/数据文件夹/缩放/字体/色板/终端）→ 会话恢复 → 文档"推进；每项走 RED→GREEN→全链→提交。缩放以 `settings.zoom` 为单一事实源（菜单改自定义项）；色板/强调色走 CSS 变量 + `data-palette/data-accent`；会话存独立 `session.json`。

**Tech Stack:** Electron 42 + React 19 + Tailwind + zustand；vitest 单测、Playwright e2e。

**Spec:** `docs/superpowers/specs/2026-12-21-settings-wiring-design.md`（本计划从 spec 推导，执行者两份都读）

## Global Constraints

- TDD：每任务先写失败测试再实现；全链 `npx tsc -b && npx eslint . && npx vitest run && npm run test:e2e` 必须绿（在 `electron-shell-bench/` 下运行）
- 新 IPC 三件套：`shared/ipc-channels.ts` + `shared/ipc-map.ts` + `defineHandler`（禁 `ipcMain.handle` 直用）
- 颜色/字体值一律 token/CSS 变量单一来源，组件内不散落硬编码色值
- 提交信息 `feat(shell):`/`fix(shell):` 中文风格，**禁 `——`**
- 每任务完成后同步 `docs/任务清单.md` 不必逐条，但批次结束必须回填；测试计数更新 README/项目概览
- 不动：编辑器分类、语言行、工作空间、`browser-nav.ts` 搜索行为（硬编码 Bing 保留）
- 占位约定：未接字段 `title="占位，待业务接入"`、本地 state、不发 IPC

## Review Focus

1. **色板/强调色在 dark 模式下的变量表**——只改亮色值会让暗色界面花屏；每套 palette/accent 必须亮暗两套值，Task 7 的 e2e 断言必须覆盖 `html.dark` 下的 computed 变量值。
2. **缩放边界与漂移**——50/200 clamp、菜单连点与步进器并发、重启后持久；Task 5 e2e 断言 `getZoomFactor` 往返 + `settings:get` 回读一致。
3. **会话恢复的循环与污染**——恢复后立即开始保存、非法/非 http URL 混入、maxTabs 夹紧、restoreTabs=false 时不读不写；Task 9 单测锁纯函数 + e2e 锁重启往返。
4. **重置的影响半径**——必须只重置设置文件（标签数、窗口位置不动）且广播即时（全 UI 回默认）；Task 3 e2e 同时断言设置回默认**与标签数不变**。
5. **移除项残留**——搜索引擎 UI 删除但地址栏搜索保留；catalog 测试（D16 断言「检查更新」存在）必须随控件退役同步，否则测试红。

---

### Task 1: schema 扩展与 sanitize 净化

**Files:**
- Modify: `shared/settings.ts`（AppSettings/DEFAULT_SETTINGS/SettingsPatch/sanitizeSettings/mergeSettingsPatch）
- Test: `shared/settings.test.ts`

**Interfaces:**
- Produces（后续任务依赖的精确字段）:
  - `appearance.palette: 'graphite' | 'neutral' | 'sand'`（默认 `'graphite'`）
  - `appearance.accent: 'signal' | 'indigo' | 'rose'`（默认 `'signal'`）
  - `appearance.zoom: number`（50–200 clamp，默认 `100`）
  - `appearance.uiFont: string`（`''` = 系统默认）
  - `terminal: { fontSize: number /*8–32，默认13*/, fontFamily: string /*''=内置栈*/, shell: string /*''=自动*/ }`
  - `browser.restoreTabs: boolean`（默认 `false`）
  - `SettingsPatch` 增 `terminal?: Partial<...>`；`mergeSettingsPatch` 合并 terminal 分区

- [ ] **Step 1: 写失败测试**（追加到 `shared/settings.test.ts`）

```ts
it('appearance 新字段净化：palette/accent 枚举回落、zoom 夹紧、uiFont 空串与类型', () => {
  const bad = sanitizeSettings({ appearance: { palette: 'nope', accent: 'nope', zoom: 999, uiFont: 123 } }).appearance;
  expect(bad.palette).toBe('graphite');
  expect(bad.accent).toBe('signal');
  expect(bad.zoom).toBe(200);
  expect(bad.uiFont).toBe('');
  expect(sanitizeSettings({ appearance: { zoom: 10 } }).appearance.zoom).toBe(50);
  const ok = sanitizeSettings({ appearance: { palette: 'sand', accent: 'rose', zoom: 125, uiFont: 'Segoe UI' } }).appearance;
  expect(ok).toEqual({ theme: 'system', palette: 'sand', accent: 'rose', zoom: 125, uiFont: 'Segoe UI' });
});

it('terminal 分区净化：fontSize 夹紧、fontFamily/shell 任意字符串透传、类型回落', () => {
  expect(sanitizeSettings({ terminal: { fontSize: 999, fontFamily: 'X', shell: 'pwsh' } }).terminal)
    .toEqual({ fontSize: 32, fontFamily: 'X', shell: 'pwsh' });
  expect(sanitizeSettings({ terminal: { fontSize: 4, fontFamily: 7, shell: null } }).terminal)
    .toEqual({ fontSize: 8, fontFamily: '', shell: '' });
  expect(sanitizeSettings({}).terminal).toEqual({ fontSize: 13, fontFamily: '', shell: '' });
});

it('browser.restoreTabs 布尔净化', () => {
  expect(sanitizeSettings({ browser: { restoreTabs: true } }).browser.restoreTabs).toBe(true);
  expect(sanitizeSettings({ browser: { restoreTabs: 'x' } }).browser.restoreTabs).toBe(false);
});
```

- [ ] **Step 2: 跑测确认失败**
  Run: `npx vitest run shared/settings.test.ts` → Expected: 3 FAILED（字段不存在）

- [ ] **Step 3: 实现 schema**——按 Interfaces 块加字段/默认值；sanitize 用既有 `asEnum`/`clampNumber`/`asBool`/字符串透传（`asNonEmptyString` 不适用：空串合法，用 `typeof === 'string' ? input : ''`）；`mergeSettingsPatch` 与 `SettingsPatch` 增 terminal 分区。

- [ ] **Step 4: 跑测确认通过** → `npx vitest run shared/settings.test.ts` 全绿
- [ ] **Step 5: 全链** `npx tsc -b && npx eslint . && npx vitest run` → 绿
- [ ] **Step 6: Commit** `feat(shell): 设置 schema 扩展（palette/accent/zoom/uiFont/terminal 分区/restoreTabs）`

---

### Task 2: 移除项（搜索引擎、关于两行、catalog 同步）

**Files:**
- Modify: `src/features/settings/categories.tsx`（应用分类删 `EnumControl 搜索引擎` + `const [engine…]`；关于分类删「检查更新」「重置设置」两个 `ActionRow`）
- Modify: `src/features/settings/settingsCatalog.ts`（删「搜索引擎」「检查更新」条目）
- Modify: `src/features/settings/settingsCatalog.test.ts`（required 列表删「检查更新」；`searchCatalog('检查更新')` 断言同步删）
- Audit: `grep -n "搜索引擎\|检查更新" e2e/ src/ docs/` —— e2e 断言随删；docs 不改历史记录

**Interfaces:**
- Consumes: Task 1（无）；Produces: 关于页仅剩版本/运行时行（Task 3 依赖此形态）

- [ ] **Step 1: 更新 catalog 测试为新预期**（先改测试 = RED：`检查更新` 仍存在于 catalog 时精确 label 断言……改为"**不应存在**"断言）

```ts
it('已移除控件不再登记（D18）', () => {
  expect(SETTINGS_CATALOG.some(e => e.label === '搜索引擎')).toBe(false);
  expect(SETTINGS_CATALOG.some(e => e.label === '检查更新')).toBe(false);
});
```
同时从 required 列表与 searchCatalog 循环中删除 `'检查更新'`。

- [ ] **Step 2: 跑测确认失败** → `npx vitest run src/features/settings/settingsCatalog.test.ts` → FAILED（条目仍在）
- [ ] **Step 3: 实现移除**——categories.tsx 三处 + settingsCatalog.ts 两处条目
- [ ] **Step 4: grep 审计残留** → `grep -rn "搜索引擎\|检查更新" e2e/ src/` 仅允许命中"不应存在"测试本身
- [ ] **Step 5: 全链 + Commit** `feat(shell): 移除搜索引擎选项与关于页检查更新/重复重置入口（D18）`

---

### Task 3: 重置设置（settings:reset + 两步确认）

**Files:**
- Modify: `shared/ipc-channels.ts`（settings 组加 `'settings:reset'`）
- Modify: `shared/ipc-map.ts`（`'settings:reset': { args: []; result: SettingsPayload }`）
- Modify: `electron/shell/settings.ts`（`SettingsStore.reset()` + `defineHandler('settings:reset', …)`）
- Modify: `src/features/settings/store.ts`（`reset(): Promise<void>` 动作，镜像 update 写法）
- Modify: `src/features/settings/categories.tsx`（数据与存储「重置设置」行接线：行内两步确认，3s 还原）
- Test: `e2e/smoke.spec.ts`（设置段追加重置断言）或新 `e2e/settings.spec.ts`

**Interfaces:**
- Produces: `SettingsStore.reset(): AppSettings`（data=DEFAULT_SETTINGS、排队落盘、返回快照）；`settings:reset` → `SettingsPayload`；渲染端 `useSettingsStore.getState().reset()`
- 语义（spec §5.5）：只重置设置文件，不动标签/窗口/userData

- [ ] **Step 1: 写失败 e2e**（settings.spec.ts 新建，复用 terminal.spec 的 launch 模板）

```ts
test('重置设置：两步确认回默认，且不影响标签', async () => {
  // launch → 设置页 → update {appearance:{theme:'dark'}, browser:{homepage:'https://ok.example/'}} → 断言生效
  // 点「重置设置」→ 按钮文案变「再次点击确认」→ 再点
  // 断言：settings:get → theme==='system' && homepage==='' ；tabs:get 数量不变
});
```

- [ ] **Step 2: 跑测确认失败** → 通道不存在 → invoke 报错
- [ ] **Step 3: 实现**——store.reset()（镜像 patch()：`this.data = DEFAULT_SETTINGS` + writeChain + 返回快照）；handler 定义（broadcast 同 settings:update 写法）；渲染端 store.reset()；categories 行内 `const [armed, setArmed]` 两步逻辑（`title` 提示、3s `setTimeout` 还原、卸载清 timer）
- [ ] **Step 4: 跑测确认通过**
- [ ] **Step 5: 全链 + Commit** `feat(shell): 重置设置接线（settings:reset + 行内两步确认，并入数据与存储）`

---

### Task 4: 数据文件夹（app:open-user-data）

**Files:**
- Modify: `shared/ipc-channels.ts` / `shared/ipc-map.ts`（`'app:open-user-data': { args: []; result: { ok: boolean; error?: string } }`）
- Modify: `electron/shell/index.ts`（`defineHandler`：`shell.openPath(app.getPath('userData'))`）
- Modify: `src/features/settings/categories.tsx`（数据文件夹 ActionRow 接线，失败 `reportIpcError`）

- [ ] **Step 1: 写失败 e2e**：`invokeOn(window,'app:open-user-data')` → `expect(result.ok).toBe(true)`（测试机会短暂弹出资源管理器，spec 已注明可接受）
- [ ] **Step 2: 确认失败** → 通道未注册
- [ ] **Step 3: 实现**（handler 返回 `{ok:false, error}` 于 openPath 返回非空错误串时）
- [ ] **Step 4: 通过 → 全链 → Commit** `feat(shell): 数据文件夹接线（app:open-user-data 打开 userData 目录）`

---

### Task 5: 界面缩放（settings.zoom 单一事实源 + 菜单自定义项）

**Files:**
- Modify: `electron/shell/menu.ts`（视图菜单：放大/缩小/恢复默认缩放从 role 改自定义项；保留三组隐藏加速器项 `CommandOrControl+=`/`numadd`/`numsub`，也改自定义；`MenuOptions` 增 `onZoomDelta(delta: number): void`、`onZoomReset(): void`）
- Modify: `electron/shell/index.ts`（createShell 接线：delta/reset → `store.patch({appearance:{zoom: clamp(zoom±10,50,200)}})`，reset→100；`registerSettingsHandlers` 增 `onApplied?: (s: AppSettings) => void` 回调 → `mainWindow?.webContents.setZoomFactor(zoom/100)`；createMainWindow 后应用初始值）
- Modify: `electron/shell/settings.ts`（patch/reset 后调 `onApplied`）
- Modify: `src/features/settings/categories.tsx`（外观「界面缩放」Stepper 接 `settings.appearance.zoom` + `onCommit`）
- Test: `e2e/smoke.spec.ts`（viewAccels 断言改造 + zoom 断言）

**Interfaces:**
- Produces: `settings.appearance.zoom`（50–200，步进 10）驱动 shell 窗口 `setZoomFactor(zoom/100)`；菜单与步进器同源

- [ ] **Step 1: 改写 smoke viewAccels 断言为新形态（RED）**——role 不复存在，断言改为：

```ts
const viewItems = await app.evaluate(({ Menu }) => {
  const view = Menu.getApplicationMenu()?.items.find(i => i.label === '视图');
  return (view?.submenu?.items ?? []).map(i => ({ label: i.label ?? '', accel: i.accelerator ?? '' }));
});
// 可见项 label 三件套 + 加速器四组（主键盘=/小键盘±/Plus/numsub）仍被锁
expect(viewItems.filter(i => ['放大','缩小','恢复默认缩放'].includes(i.label)).map(i => i.accel))
  .toContain('CommandOrControl+Plus');
expect(viewItems.map(i => i.accel)).toEqual(expect.arrayContaining(
  ['CommandOrControl+=', 'CommandOrControl+numadd', 'CommandOrControl+numsub']));
```

- [ ] **Step 2: 追加 zoom e2e 断言**：`settings:update {appearance:{zoom:125}}` → `app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor())` ≈ `1.25`；经 `Menu…items.find(label==='放大').click()` 模拟菜单 → getZoomFactor≈`1.35` 且 `settings:get` 回读 `zoom===135`；`update zoom:999` → 回读 200 且 factor 2
- [ ] **Step 3: 确认失败** → 跑 smoke 红
- [ ] **Step 4: 实现**（菜单自定义项 + onApplied 链 + Stepper 接线；clamp 复用 sanitize 的 50–200 常量，导出 `ZOOM_MIN/ZOOM_MAX/ZOOM_STEP` 供菜单用）
- [ ] **Step 5: smoke 单跑绿 → 全链 → Commit** `feat(shell): 界面缩放接线（settings.zoom 单一事实源，视图菜单改自定义项同源）`

---

### Task 6: 界面字体（--ui-font CSS 变量）

**Files:**
- Modify: `tailwind.config.ts`（`fontFamily.sans` 首项改 `'var(--ui-font)'`，其后保留系统回退栈）
- Modify: `src/index.css`（`:root { --ui-font: <现 sans 栈>; }`）
- Modify: `src/App.tsx`（主题 effect 旁：`settings.appearance.uiFont` 非空 → `document.documentElement.style.setProperty('--ui-font', `"${uiFont}", system-ui, sans-serif`)`；空 → `removeProperty`）
- Modify: `src/features/settings/categories.tsx`（「界面字体」占位下拉改真实 select：`''`系统默认 / Segoe UI / Microsoft YaHei UI / PingFang SC / Consolas，`value=settings.appearance.uiFont`）

- [ ] **Step 1: 失败 e2e**：`settings:update {appearance:{uiFont:'Consolas'}}` → `getComputedStyle(document.body).fontFamily` 含 `Consolas`；改回 `''` → 不含（回退系统栈）
- [ ] **Step 2: 确认失败 → 实现（Step 3）→ 通过（Step 4）**
- [ ] **Step 5: 全链 + Commit** `feat(shell): 界面字体接线（--ui-font 变量单一来源）`

---

### Task 7: 主题调色板 + 强调色（CSS 变量表）

**Files:**
- Modify: `tailwind.config.ts`（`mist`、`graphite.*`、`signal.*` 色值改 `var(--mist)`、`var(--graphite)`…；`readout` 与 `boxShadow` 不动——spec 注明）
- Modify: `src/index.css`（三段变量表：`:root` 默认亮色、`html.dark` 默认暗色、`[data-palette='neutral']`/`[data-accent='indigo']`… 各自亮暗值——**每套必须亮暗两组**，Review Focus #1）
- Modify: `src/App.tsx`（主题 effect 处同步 `document.documentElement.dataset.palette/accent = settings.appearance.*`）
- Modify: `src/features/settings/categories.tsx`（两组色板按钮：占位 state → `settings.appearance.palette/accent` + `update`，选中态 ring 用 token 类）

**Interfaces:**
- Produces: `html[data-palette]`/`html[data-accent]` 与 `--mist/--graphite*/--signal*` 变量；组件零改动（token 类自动跟随）
- 色值：由实施者按 spec"保持仪表台调性"从现有 graphite/mist/signal 派生（中性灰=去蓝调、暖沙=暖米调；indigo/rose 沿 signal 明度曲线取阶）——每套 亮/暗 × mist+graphite4阶+signal6阶

- [ ] **Step 1: 失败 e2e**：

```ts
await setSettings({ appearance: { palette: 'neutral' } });
// html dataset.palette==='neutral' 且 getComputedStyle(html).getPropertyValue('--mist').trim() 变值（≠默认 #F4F6F9）
await setSettings({ appearance: { theme: 'dark', palette: 'neutral' } });
// dark 下 --mist 再变（≠上一步值）——锁暗色表存在
await setSettings({ appearance: { accent: 'indigo' } });
// --signal 变值；theme 回 light、palette 回 graphite 收尾
```

- [ ] **Step 2: 确认失败 → Step 3 实现（先变量表与 config 接 var，再 data-* 打标，再色板按钮）→ Step 4 通过**
- [ ] **Step 5: 视觉自检**（CDP 截图三套 × 亮暗，确认无花屏）+ 全链 + Commit `feat(shell): 主题调色板与强调色接线（CSS 变量表，亮暗双套）`

---

### Task 8: 终端设置接线（字体/字号/shell + spawn 失败反馈）

**Files:**
- Modify: `electron/shell/terminal.ts`（导出 `resolveShell(setting: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string`——`setting || env.ComSpec || (win32 ? 'powershell.exe' : env.SHELL ?? '/bin/bash')`；`TerminalManagerDeps` 增 `shell(): string`；spawn 用 `resolveShell(this.deps.shell(), process.env, process.platform)` 并 try/catch → `throw new Error('终端启动失败：…')`）
- Modify: `electron/shell/index.ts`（deps.shell = `() => store.get().terminal.shell`）
- Modify: `src/features/shell/TerminalView.tsx`（订阅 `settings.terminal` → `term.options.fontFamily/fontSize` 热更新，空串/0 回退内置 `Cascadia Code, Consolas, ui-monospace, monospace`/13——同 theme 的 keep-alive 模式；spawn 链 `.catch(() => undefined)` 改 `.catch(reportIpcError)`）
- Modify: `src/features/settings/categories.tsx`（终端三项：占位 → `settings.terminal.*` + `update`）
- Test: `electron/shell/terminal.test.ts`（resolveShell 单测）+ e2e 字体断言

**Interfaces:**
- Produces: `resolveShell(setting, env, platform): string`；`TerminalManagerDeps.shell(): string`

- [ ] **Step 1: 失败单测**（terminal.test.ts）：

```ts
it('resolveShell：设置优先，空串回退 ComSpec/平台默认', () => {
  expect(resolveShell('pwsh', {}, 'win32')).toBe('pwsh');
  expect(resolveShell('', { ComSpec: 'C:/Windows/cmd.exe' }, 'win32')).toBe('C:/Windows/cmd.exe');
  expect(resolveShell('', {}, 'win32')).toBe('powershell.exe');
  expect(resolveShell('', { SHELL: '/bin/zsh' }, 'linux')).toBe('/bin/zsh');
  expect(resolveShell('', {}, 'linux')).toBe('/bin/bash');
});
```

- [ ] **Step 2: 失败 e2e**：`settings:update {terminal:{fontFamily:'Consolas', fontSize:18}}` → `.xterm` computed `font-family` 含 Consolas、`font-size` = 18px
- [ ] **Step 3: 确认两处失败 → 实现 → 通过**
- [ ] **Step 4: 全链 + Commit** `feat(shell): 终端字体/字号/shell 设置接线 + spawn 失败反馈`

---

### Task 9: 恢复上次标签（session-state + restoreTabs）

**Files:**
- Create: `electron/shell/session-state.ts`（纯核心 `sanitizeSession(raw: unknown): string[]`——仅 http/https 绝对 URL、去重、上限 `MAX_SESSION_TABS=20`；外层 `loadSession(userDataDir): string[]` / `saveSession(userDataDir, urls): Promise<void>`（atomicWriteFile，仿 window-state.ts）/ `clearSession`）
- Modify: `electron/shell/surface/tab-registry.ts`（`TabRegistryDeps` 增 `onChanged?: () => void`，`publish()` 末尾调用）
- Modify: `electron/shell/index.ts`（registry 初始化后：`store.get().browser.restoreTabs` 为真 → `loadSession` → 逐个 `registry.create(url)`（受 maxTabs 自然夹紧）→ `activate` 首个恢复项；`onChanged` → 500ms debounce → restoreTabs 真时 `saveSession(snapshot web urls)`，假时不动文件）
- Modify: `src/features/settings/categories.tsx`（「恢复上次标签」占位 BoolControl → `settings.browser.restoreTabs` + `update`）
- Test: `session-state` 单测（sanitizeSession 纯函数）+ e2e 重启往返

**Interfaces:**
- Produces: `sanitizeSession(raw): string[]`、`loadSession/saveSession/clearSession(dir)`；`TabRegistryDeps.onChanged?: () => void`

- [ ] **Step 1: 失败单测**（新建 `electron/shell/session-state.test.ts`）：

```ts
it('sanitizeSession：仅 http/https、去重、上限20、坏值丢弃', () => {
  expect(sanitizeSession({ tabs: ['https://a.example/', 'http://b.example/', 'javascript:alert(1)', 'ftp://x/', 42, 'https://a.example/'] }))
    .toEqual(['https://a.example/', 'http://b.example/']);
  expect(sanitizeSession({ tabs: Array.from({length: 30}, (_,i) => `https://h${i}.example/`) })).toHaveLength(20);
  expect(sanitizeSession(null)).toEqual([]);
});
```

- [ ] **Step 2: 失败 e2e**（同 userData 两次 launch）：首launch `settings:update {browser:{restoreTabs:true}}` → 自起 HTTP 服务 → `browser:navigate` 开 web 标签 → `app.close()` → 二launch（同 dir）→ `tabs:get` 含该 URL 的 web 标签
- [ ] **Step 3: 确认失败 → 实现（session-state + registry onChanged + 启动恢复 + UI）→ 通过**
- [ ] **Step 4: 反向断言**（并入同 e2e 或第二用例）：restoreTabs=false 时关开 → web 标签**不**恢复
- [ ] **Step 5: 全链 + Commit** `feat(shell): 恢复上次标签（session.json + restoreTabs 开关）`

---

### Task 10: 文档回填、计数、批次收尾

**Files:**
- Modify: `docs/设计文档.md`（D18 record：全批次决策/方案/验证）
- Modify: `docs/任务清单.md`（变更记录一条）
- Modify: `README.md` / `docs/项目概览.md`（测试计数按最终实数回填，e2e spec 数同步）

**Interfaces:** 无代码依赖；Consumes: Task 1–9 全绿

- [ ] **Step 1: 全链终跑** `npx tsc -b && npx eslint . && npx vitest run && npm run test:e2e` → 记录最终计数
- [ ] **Step 2: 回填 D18 + 变更记录 + 计数**
- [ ] **Step 3: Commit** `docs(shell): 设置接线批次 D18 入档与计数回填`
- [ ] **Step 4: 打包复验** `npm run package` + 打包版 CDP 抽验（色板切换、重置、恢复标签至少各一）——spec §7.6 的"发布前必跑"约定

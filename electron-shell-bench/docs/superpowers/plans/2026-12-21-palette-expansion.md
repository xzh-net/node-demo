# 色板扩展（大厂原色）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 表面色 3→7、强调色 3→7（复刻大厂原色），调色板芯片改双色拼接预览。

**Architecture:** 枚举只增不改（零迁移）；色值唯一来源 `shared/palette.ts` 表格扩容；tailwind `rgb(var(--x-rgb) / <alpha-value>)` 与 cssVars 产键逻辑不动（`put` 循环自动覆盖新表）；swatch 数组与 UI 在 categories.tsx 同步扩容 + 双色 style。

**Tech Stack:** Electron + React + Tailwind + vitest/Playwright（同 D18）。

**Spec:** `docs/superpowers/specs/2026-12-21-palette-expansion-design.md`（色值表为权威）

## Global Constraints

- TDD：先失败测试；全链 `npx tsc -b && npx eslint . && npx vitest run && npm run test:e2e` 绿（`electron-shell-bench/` 下）
- 现有 3+3 套色值一个字节不改（被单测/e2e 锁定）；枚举只增不改
- 色值一律 `shared/palette.ts` 唯一来源，组件不散落硬编码
- 提交 `feat(shell):` 中文、禁 `——`；计数回填 README/项目概览

## Review Focus

1. **旧设置向后兼容**：graphite/neutral/sand/signal/indigo/rose 必须继续合法且值不变——Task1 单测既有"默认套=历史值"断言即锁，新增"旧值经 sanitize 仍原样通过"断言加固。
2. **双色拼接的暗色表现**：浅半（mist）在 dark 模式下需可见边框——Task2 实现时给芯片加 `border border-slate-200 dark:border-white/10`，e2e 断言 style 同时含 mist 与 graphite900 两个 hex（拼接真实存在）。
3. **未知/旧值回落**：枚举扩员不得破坏 asEnum 回落——既有 `palette: 'nope' → graphite` 断言继续绿即证。

---

### Task 1: schema 枚举扩容 + 色表 + 单测

**Files:**
- Modify: `shared/settings.ts`（`PALETTES`/`ACCENTS` 常量数组 +4）
- Modify: `shared/palette.ts`（`SURFACES` +4、`SIGNALS` +4，值抄 spec 色值表）
- Test: `shared/palette.test.ts`（互不相同 3→7、新值锁定、旧值兼容）

**Interfaces:**
- Produces: `Palette` = graphite|neutral|sand|vscode|github|notion|windows；`Accent` = signal|indigo|rose|ant|douyin|google|wechat（Task2 的 swatch 数组按此扩）

- [ ] **Step 1: RED**——palette.test 改断言：
  - `new Set(mists).size` 期望 `7`、`new Set(signals).size` 期望 `7`
  - 新增锁定：`SURFACES.vscode.mist === '#F3F3F3'`、`SURFACES.github.mist === '#F6F8FA'`、`SURFACES.notion.graphite === '#37352F'`、`SURFACES.windows.graphite900 === '#202020'`、`SIGNALS.ant.DEFAULT === '#1677FF'`、`SIGNALS.google.DEFAULT === '#4285F4'`
  - 新增旧值兼容：`sanitizeSettings({ appearance: { palette: 'sand', accent: 'rose' } }).appearance` 仍原样返回
  - 跑 `npx vitest run shared/palette.test.ts shared/settings.test.ts` → Expected: FAIL（新键缺失 TS/运行时错）
- [ ] **Step 2: GREEN**——`PALETTES`/`ACCENTS` 数组按 spec 扩员（类型联合自动变宽）；`SURFACES`/`SIGNALS` 按 spec 表补4套（700/800 中间阶抄 spec 文档）
- [ ] **Step 3: 跑测通过** → `npx vitest run shared/palette.test.ts shared/settings.test.ts` 全绿
- [ ] **Step 4: 全链 vitest** → 166+ 新增用例全绿
- [ ] **Step 5: Commit** `feat(shell): 色板枚举与色表扩容至7+7（大厂原色，零迁移）`

### Task 2: swatch UI 双色拼接 + e2e

**Files:**
- Modify: `src/features/settings/categories.tsx`（`PALETTE_SWATCHES`/`ACCENT_SWATCHES` +4；色板芯片双色 style）
- Test: `e2e/settings.spec.ts`（色板用例追加 vscode 点击断言）

**Interfaces:**
- Consumes: Task1 的枚举与 `SURFACES`
- Produces: 芯片 style = `linear-gradient(90deg, <mist> 0 50%, <graphite900> 50% 100%)`（值来自 `SURFACES[id]`，无字面量）

- [ ] **Step 1: RED**——settings.spec 色板用例末尾（复原断言前）追加：
  ```ts
  await window.getByRole('button', { name: '调色板 vscode' }).click();
  await expect.poll(async () => (await readVars()).mist).toBe('#F3F3F3');
  const chipStyle = await window.evaluate(() =>
    document.querySelector('[aria-label="调色板 vscode"]')?.getAttribute('style') ?? '',
  );
  expect(chipStyle).toContain('#F3F3F3'); // 双色拼接浅半
  expect(chipStyle).toContain('#1E1E1E'); // 双色拼接深半
  ```
  跑 `npm run test:e2e -- settings.spec.ts` → Expected: FAIL（按钮不存在）
- [ ] **Step 2: GREEN**——两个 swatch 数组按 spec 扩员；色板芯片改双色 `style={{ background: linear-gradient(...) }}` + 保留 `border border-slate-200 dark:border-white/10`（Review Focus #2）
- [ ] **Step 3: 跑测通过** → settings.spec 全绿
- [ ] **Step 4: Commit** `feat(shell): 色板芯片双色拼接预览 + 大厂色板/强调色入UI`

### Task 3: 文档与收尾

**Files:**
- Modify: `docs/设计文档.md`（D19 record）、`docs/任务清单.md`（变更记录）、`README.md`/`docs/项目概览.md`（计数）

- [ ] **Step 1: 全链终跑** → 记录最终计数
- [ ] **Step 2: D19 + 变更记录 + 计数回填**
- [ ] **Step 3: Commit** `docs(shell): 色板扩展 D19 入档与计数回填`

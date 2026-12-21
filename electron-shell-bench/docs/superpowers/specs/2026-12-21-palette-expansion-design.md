# 色板扩展（大厂原色）· 短设计（2026-12-21）

> 状态：待用户批准色值表。批准后按 superpowers:writing-plans 出计划执行。
> 用户裁定：① 复刻大厂原色（保留现有3+3，旧设置零迁移零破坏）② 调色板芯片改双色拼接预览。

## 意图

设置-外观的可选色太少（表面3+强调3），按互联网大厂常用主题扩展到 **表面7 + 强调7**，颜色直接取大厂公开主色/界面色，辨识度优先。

## 约束

- 既有 `Palette`/`Accent` 枚举只增不改（旧值继续合法，sanitize 自动放行，无迁移）
- 色值唯一来源仍是 `shared/palette.ts`；tailwind 走 `rgb(var(--x-rgb) / <alpha-value>)` 不动
- 每套表面 = `{mist(亮色底), graphite(浅色文字/终端底), 700(hover), 800(卡片), 900(暗色基底)}`；
  每套强调 = 7 键 `{DEFAULT,50,100,400,500,600,700}`
- 现有3套数值**一个字节都不改**（e2e/palette 单测锁着）

## 表面色（新增4套，值为大厂公开界面色）

| id | 名称 | mist（亮底） | graphite（浅字/终端底） | 700 | 800 | 900 | 出处 |
|---|---|---|---|---|---|---|---|
| `vscode` | VS Code | `#F3F3F3` | `#333333` | `#2D2D30` | `#252526` | `#1E1E1E` | VS Code 工作台亮/暗色 |
| `github` | GitHub | `#F6F8FA` | `#0D1117` | `#21262D` | `#161B22` | `#010409` | GitHub canvas/fg 官方色 |
| `notion` | Notion | `#F7F7F5` | `#37352F` | `#2F2F2F` | `#202020` | `#191919` | Notion 暖白页 + 暗色体系 |
| `windows` | Windows 11 | `#F3F3F3` | `#1F1F1F` | `#3A3A3A` | `#2B2B2B` | `#202020` | Win11 mica 亮/暗色 |

保留：`graphite`（默认）/ `neutral` / `sand` 原值不动。

## 强调色（新增4套，值为大厂官方主色阶）

| id | 名称 | DEFAULT/500 | 50 | 100 | 400 | 600 | 700 | 出处 |
|---|---|---|---|---|---|---|---|---|
| `ant` | Ant 蓝 | `#1677FF` | `#E6F4FF` | `#BAE0FF` | `#4096FF` | `#0958D9` | `#003EB8` | Ant Design 蓝色系官方值 |
| `douyin` | 字节红 | `#FE2C55` | `#FFF5F7` | `#FFDCE3` | `#FF5C77` | `#E02449` | `#C21E3F` | 抖音品牌红派生色阶 |
| `google` | Google 蓝 | `#4285F4` | `#E8F0FE` | `#D2E3FC` | `#669DF6` | `#1A73E8` | `#174EA6` | Google Blue 官方色阶 |
| `wechat` | 微信绿 | `#07C160` | `#ECFDF3` | `#D0F5DF` | `#38D47A` | `#06AD56` | `#059448` | 微信品牌绿派生色阶 |

保留：`signal`（默认）/ `indigo` / `rose` 原值不动。

## 交互与呈现

- 色板芯片 → **双色拼接**：左半 `SURFACES[id].mist`、右半 `SURFACES[id].graphite900`（linear-gradient 硬停靠，单 style 值来自 palette.ts，无硬编码）
- 强调色芯片维持单色圆点（色相差异本就明显）
- 设置页两行 hint 更新（"共7 套"不写死数字，避免再过期）

## 测试（TDD）

1. **单测**（palette.test 改+增）：互不相同断言 3→7；新增4套关键值锁定（vscode/github/notion/windows 的 mist + ant/google 的 DEFAULT）
2. **e2e**（settings.spec 色板用例增）：点 `调色板 vscode` → `--mist` 变 `#F3F3F3`（新值真实接线）；现有 graphite/neutral/sand 断言不动
3. 全链：tsc/eslint/vitest/e2e；计数回填 README/概览

## 影响面

schema 枚举 +1 类型联合、palette.ts 表 +4+4、categories 两个数组 +4+4 与芯片双色化、测试 3 文件。无 IPC 变更、无迁移、无文档历史改写（D19 记录新增）。

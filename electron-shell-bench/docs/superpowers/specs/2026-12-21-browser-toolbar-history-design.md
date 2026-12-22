# 浏览器功能区 + 新标签历史 · 设计（2026-12-21）

> 状态：待用户批准。用户裁定：范围=**核心集**（历史列表 + 历史按钮 + `...`菜单低成本项）；对标 maru 但**不看 UI**（抄功能不抄样式）；"打开空白浏览器显示历史记录"= 完整版（持久化）。

## 意图

补齐浏览器表面的两块能力（对标 marudesk）：
1. **空白新标签显示「最近」浏览历史**（主流浏览器新标签页通用能力）
2. **地址栏右侧功能区**：历史按钮（最近下拉）+ `...` 更多菜单（核心集）

## 范围（核心集，用户拍板）

| 项 | 来源 | 说明 |
|---|---|---|
| 新标签历史列表 | 用户明确要求 | 完整版：持久化/去重/上限/点击导航 |
| 地址栏右侧历史按钮 | maru `BrowserHistoryMenu` | 最近12条下拉，点击导航；无历史时显示禁用项 |
| `...` 菜单 | **用户截图六项（2026-12-21 晚纠正，覆盖此前"核心集"提案）** | 放大 / 缩小 / 重置缩放（level=0 灰态）/ 复制链接 / 在浏览器中打开 / 清除历史记录 |
| 快捷访问「打开历史」 | 配套入口 | = 打开一个空白新标签（唤出历史面板） |

**明确不做**（沿用既有裁定，除非用户另行推翻）：页内查找、下载、复制截图、音频开关、页面工具栏开关、独立历史页（清除入口已按用户截图回归）。（网页缩放菜单项已按用户截图2026-12-21回归，Ctrl+= 键位仍归界面缩放）

## 数据层（唯一来源）

- 新增 `electron/shell/history.ts`：`HistoryStore`
  - `record(url, title?)`：仅 http/https；**按 URL 去重**（新记录移到头部）；**上限 100**
  - `list(limit)`：返回最近条目 `{url, title, visitedAt}`
  - 纯净化 `sanitizeHistory(raw)`（坏值丢弃/去重/上限）+ `history.json`（userData）
  - 写策略：导航低频 → **debounce 500ms 异步原子写** + `close`/`before-quit` **同步冲刷**（复用 D18 会话落盘教训）
- 记录钩子：`tab-host` 的 `did-navigate`（主框架）→ `deps.onHistory(url)`；`page-title-updated` → `deps.onHistoryTitle(url, title)` 补标题（首访标题常未就绪）

## IPC（三件套照旧）

- `history:list`：`args: [limit?: number] → { entries: Array<{url,title,visitedAt}> }`（缺省20）
- `browser:reload` 扩展：`args: [options?: { hard?: boolean }]` → 强刷走 `reloadAndIgnoreCache`（契约向后兼容，无参=原行为）
- 其余动作零新通道：复制链接=渲染端 `navigator.clipboard`；复制标签页=既有 `tabs:open`（store.openTab 补 url 参数）；开发者工具=既有 `app:toggle-devtools`；设置=既有 `openFeature('#/settings')`

## UI（不看 UI，只抄功能；样式走我们自己的 token）

### 1. 空白新标签历史面板
- **显示条件**：激活标签是 web 且无 url → 内容区渲染「最近」面板（条目=首字母方块+标题+URL，CSP `img-src 'self'` 不拉外站图标，与 TabBar 同策略；空态「暂无浏览记录」）
- **视图让位（关键决策）**：空白标签照常创建 WebContentsView（about:blank），但 `tab-host.sync` 对**无 url 的 web 标签隐藏视图**；导航拿到 url 后自动显示——导航 handler 的 view 路径零改动，面板不会被白色 about:blank 盖住
- **渲染层配合**：`renderPage` feature 页可见条件叠加"非空白 web 激活"（否则工作台从面板下露出）
- 点击条目 → `browser:navigate`（激活的空白标签有 view → 走既有 view 路径 ✓）

### 2. 地址栏右侧功能区（Navbar 行内，右对齐）
- **历史按钮**（lucide `History` 时钟图标）：点开**原生弹出**（`menu:popup-items`，最近12条）→ 点条目导航
- **`...` 按钮**（`MoreVertical`）：**原生弹出**六项（上表；用户截图裁定）；禁用态规则：无 URL 时复制链接/在浏览器中打开禁用、level=0 时重置缩放灰态
- **决策记录（2026-12-21 晚两次修正 + 2026-12-22 验证链定稿）**：① 初版按 maru 原生动态菜单 → 曾改**渲染端下拉**（理由：原生项 e2e 无法自动点击）→ **用户实测"点击按钮页面跳走了"**——渲染端下拉必须 useOccluder 遮挡原生网页视图（hideAll 藏视图露出工作台，URL 并未变），**改回原生弹出 `menu:popup-items`（页面零遮挡，maru 同款行为）**；② 自动化盲区的补偿定稿：菜单内容/分发抽纯函数 `navbar-menu.ts` 单测锁定（六项/灰态/分组/动作分发）+ e2e 主进程 `Menu.prototype.popup` 包装探针（弹出真实发起、this=菜单实例）+ **视图实例 `setVisible` 包装——菜单打开期间零 false 调用 = "跳走"根因机制（hideAll）从未触发** + 程序化 `MenuItem.click()` 走选择链路（与用户点击同一回调；OS 注入按键受前台锁不稳且抢用户焦点，弃用）+ 打包截图目检视觉层（菜单渲染/中文标签）+ 空条目业务错误快验处理器存在（"通道未注册"文案不同不会误绿）。功能语义与 maru 完全一致，样式自定（用户明说不看 UI）

### 3. 快捷访问
- 新命令「打开历史」：打开空白新标签（复用 `tabs:open` 无参路径）

## 测试（TDD）

- **单测**：`sanitizeHistory`（http/https 白名单、去重移头、上限100、坏值）；`HistoryStore` 写读往返（临时目录）
- **e2e**（settings/新增 spec）：
  1. 导航产生历史 → 开空白标签 → 面板可见含该条目 → 点击条目导航成功
  2. **重启同 userData → 历史仍在**（持久化）
  3. 无历史 → 空态文案
  4. 历史按钮下拉可见、条目可点
  5. `...` 菜单项齐全（核心集7项）+ 无 URL 时禁用态 + 复制链接/复制标签/设置/devtools 动作各断言
  6. `browser:reload {hard:true}` 契约（通道参数兼容）
- 计数回填 README/概览；D20 入档

## 影响面

新增 `electron/shell/history.ts`(+test)、`history:list` 通道、tab-host 两个钩子与 sync 隐藏条件、App/Navbar 条件渲染与两个下拉、QuickAccess 命令、store.openTab url 参数、`browser:reload` 参数扩展；不碰既有非目标裁定。

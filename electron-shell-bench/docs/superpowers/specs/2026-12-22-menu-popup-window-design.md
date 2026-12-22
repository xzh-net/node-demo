# D23 设计：自绘菜单弹窗（2026-12-22）

来源：用户反馈"没有置灰"（附参考图：禁用项浅灰 + CTRL 键帽）。此前 D20 用原生 `Menu.popup`，两条硬伤在打包实测后定案：**① 禁用态=系统菜单固有色，无任何样式 API**（FLAGS 直读 `enabled=false`×5，渲染六项同色，连系统灰都未体现）；**② 原生菜单项无法被 e2e 点击**（平台盲区，验证只能靠间接探针，已两次因此假绿/绕路）。

## 方案

- **载体**：独立透明 `BrowserWindow`（frame:false、transparent、skipTaskbar、alwaysOnTop、focusable）加载 `src/menu-popup.html`（vanilla 轻页，无 React）
  - 独立窗口浮于网页之上 → 天然无 D20"渲染端下拉遮挡视图跳走"问题
  - 普通窗口 → Playwright 可枚举/可点击 → 菜单链路首次进 e2e
- **样式**（参考图对齐）：白卡片圆角 8px + 投影；**禁用 `#b6bdc9` 浅灰、可点 `#1f2937` 近黑**；hover 浅底；分隔线 `#eef2f7`；四周 18px 留白容纳投影（与几何 `MARGIN` 常量对齐）
- **几何** `popupWindowBounds`（纯函数，单测 5 条）：锚点=按钮右下角（渲染端 CSS px × zoomFactor → 屏幕 DIP，D12 同源换算；缺省光标）；右/左/顶钳 4px；下缘放不下翻转到锚点上方
- **结算**：点选/取消 → `menu:choose {id|null}`（幂等单例）；失焦、主窗重获焦点即关；旧窗 `closed` 只认当前窗口防误杀；条目 JSON 走 `location.hash`（同源文档 URL 由入口 `new URL('menu-popup.html', entry)` 派生，dev/prod 同法）
- **鉴权**：`authorize.addTrustedPathname` 同 origin 多文档白名单——按入口派生 pathname 登记；未登记同源文档仍拒、异源同路径仍拒、`clearTrustedEntry` 连带清（单测 3 条）
- **契约**：`menu:popup-items {items, at?}`（at=按钮右下角 CSS px）→ `{chosen}`；新增 `menu:choose {id}` → `{ok}`；Navbar 只多传一个 `at`

## 不做

- CTRL +/− 键帽提示：`Ctrl+=` 按 D18 是界面缩放，标在网页缩放项会误导（沿用 D20 裁定；用户再要求再议）
- 暗色主题菜单：参考图为浅色，卡片恒白（后续需要再随 palette 扩）

## 测试

- 单测：几何 5 条（常规/右钳/下翻/顶钳/行数定高）、鉴权 3 条；删除原生模板/结算 5 条（menu-popup-items 退场）
- e2e（history.spec ③④ 改写）：弹窗出现 → 六项内容 → **置灰 rgb 断言**（`rgb(182,189,201)` vs `rgb(31,41,55)`）→ 真点「放大」→ zoom+1 且关窗 → Esc 取消无动作 → 空白五项浅灰 + 真点「清除」→ 历史清空 + 面板实时刷新；`ignoreClosed` 容忍"交互送达即销毁"的应答竞态（结局断言兜底）
- 打包抽验：弹窗 capturePage 截图目检浅灰置灰

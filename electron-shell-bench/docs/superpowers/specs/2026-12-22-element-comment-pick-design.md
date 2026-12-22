# D21 设计：元素选择添加评论入口（2026-12-22）

来源：用户指令——"现在浏览记录的按钮功能 实际是元素选择添加评论功能，选择元素要实现，弹出评论框，不需要实现功能"，附截图（按钮区 + 悬浮提示"选择要评论的元素 CTRL SHIFT C"）。

## 范围

- **做**：地址栏右侧「浏览历史」按钮原位改造为元素选择入口；选择态（悬停高亮 + 元素标签）；点选 → 弹评论框（纯 UI 占位）；`Ctrl+Shift+C` 快捷键；悬浮提示按截图（文案 + 键帽）
- **不做**：评论的保存/存储/关联（用户裁定"不需要实现功能"）；选择态的按钮高亮指示；iframe 内元素拾取
- **历史功能去留**：不删——入口收敛到空白标签「最近」面板 + `...` 菜单「清除历史记录」（`history:list/clear` 通道与面板全部保留）

## 关键决策

1. **注入式而非桥式**：WebContentsView 无 preload（决议 D1：外部站点零 IPC 能力）→ 选择器脚本以 `executeJavaScript` 注入页面主世界自治运行。
2. **toggle 无状态**：同一脚本反复执行即开关（`window.__sbPick` 存在 → 调 `off()` 后返回）；页面导航脚本消亡 → 下次执行即 ON。主进程不维护模式状态、无回传通道（不依赖 console-message——版本签名差异/伪造面全部规避）。
3. **零桥契约**：注入脚本不携带任何 Node/IPC 能力（单测锁 `ipcRenderer`/`require(`/`eval(`/`shellbench` 面）；页面侧即使伪造 console 也拿不到任何能力（脚本根本不听 console）。
4. **快捷键**：`before-input-event` 拦 `Ctrl+Shift+C`（F12 调试同款模式），`preventDefault` 防页面/DevTools 抢占；仅 web 视图内生效（选择对象只可能是页面元素）。
5. **禁用态与提示**：空白标签无视图 → 按钮禁用；悬浮提示挂在 wrapper `group`（禁用按钮自身不触发 hover）。
6. **评论框位置**：in-page `position:fixed`（点击点右下偏移，越界钳制）——原生视图永远压在宿主 DOM 之上，宿主渲染层无法承载此浮层（D20"跳走"同根因的另一面）。

## 测试策略

- **单测**（`comment-pick.test.ts`）：脚本契约——toggle 守卫 / 高亮要素 / 点击截获 / 占位约定 / Esc 全清理 / 零桥面
- **e2e**（`comment-pick.spec.ts`）：合成事件驱动真实行为——mousemove→高亮标签、click→评论框（cap/按钮/title 占位）、textarea 本地值、确定→全清理、`sendInputEvent` Ctrl+Shift+C（同输入管道）、Esc 清理、空白标签禁用、悬浮提示文案与键帽
- **history.spec 联动**：功能区弹出用例改走 `...` 菜单（历史按钮已不存在），选择链断言改为菜单首项 → `browser:zoom` level+1

## 已知边界（入档）

- 仅顶层文档：`elementFromPoint` 不穿透 iframe
- 选择态无按钮高亮指示（页内高亮即反馈；后续如需可加通道广播）
- 注入浮层配色内联硬编码（外部页面无 palette token，注入上下文约束）

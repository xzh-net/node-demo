// IPC 拒绝的统一用户反馈（壳级约定）：剥 "Error:" 前缀后弹窗 + 控制台留痕。
// 覆盖：Ctrl+T / 竖栏网页 / 快捷访问新建标签 / TabBar 操作——
// 标签上限、注册表拒绝等失败必须有可见反馈，不能静默（评审 Important）。

export function reportIpcError(error: unknown): void {
  console.error('[shellbench] 操作失败:', error);
  window.alert(String(error).replace(/^Error:\s*/, ''));
}

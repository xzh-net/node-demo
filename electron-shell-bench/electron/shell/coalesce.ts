// 事件合并：同一同步批次内的多次触发只执行一次，且只带最后一次的参数。
// 用途：高频状态流（导航事件、窗口 resize、将来 CDP 事件）推送渲染端时
// "只要最新态"，避免渲染端被中间态刷屏。纯函数式工具，可直测。

export function coalesce<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void,
): (...args: TArgs) => void {
  let pending = false;
  let latest: TArgs | null = null;

  return (...args: TArgs) => {
    latest = args;
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      const payload = latest;
      latest = null;
      if (payload) fn(...payload);
    });
  };
}

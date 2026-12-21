// 覆盖层遮罩接缝：打开期间让 web 视图让位，关闭/卸载时恢复。
// 根因：WebContentsView 是原生子视图，绘制在渲染层之上——覆盖层
// （快速访问弹框、顶栏下拉）伸进内容区（web 激活时视图 top = 108 = CHROME_HEIGHT + ROW_HEIGHT，D12）会被网页盖住。
// 任何覆盖层组件挂载即遮罩、卸载即恢复，无需调用方关心恢复时机。

import { useEffect } from 'react';

export function useOccluder(open: boolean): void {
  useEffect(() => {
    if (!open) return;
    void window.shellbench.invoke('surface:set-occluded', true).catch(() => undefined);
    return () => {
      void window.shellbench.invoke('surface:set-occluded', false).catch(() => undefined);
    };
  }, [open]);
}

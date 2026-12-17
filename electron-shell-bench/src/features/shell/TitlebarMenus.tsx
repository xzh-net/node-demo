// 标题栏自绘菜单（方案①）：无边框窗口渲染不出原生菜单栏（平台限制，见
// DEVELOPMENT.md §9），这里把顶层菜单"搬"进自己的 chrome——
// 标签经 menu:list 从主进程取（渲染端零硬编码，菜单结构永远与主进程一致），
// 点击 menu:popup 在标签下方弹出原生子菜单（复用同一份应用菜单，含加速器语义）。

import { useEffect, useState } from 'react';
import type { MouseEvent } from 'react';

interface MenuLabel {
  index: number;
  label: string;
}

export function TitlebarMenus() {
  const [items, setItems] = useState<MenuLabel[]>([]);

  useEffect(() => {
    void window.shellbench
      .invoke('menu:list')
      .then(result => setItems(result.items))
      .catch(() => setItems([]));
  }, []);

  if (items.length === 0) return null;

  const open = (item: MenuLabel, event: MouseEvent<HTMLButtonElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    void window.shellbench
      .invoke('menu:popup', { index: item.index, x: rect.left, y: rect.bottom })
      .catch(() => undefined);
  };

  return (
    <div className="no-drag flex items-center">
      {items.map(item => (
        <button
          key={item.index}
          type="button"
          className="rounded px-2 py-1 text-[13px] text-graphite/80 transition-colors hover:bg-slate-100 hover:text-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
          onClick={event => open(item, event)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

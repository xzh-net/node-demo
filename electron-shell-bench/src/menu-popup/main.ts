// D23 自绘菜单弹窗渲染（vanilla 轻页，不引 React——独立一次性弹层）：
// - 条目来自 location.hash（主进程 JSON，构建期与几何常量对齐见 menu-popup.html 注释）
// - 点选/取消经 menu:choose 回主进程结算（主进程关窗，渲染端无需自关）
// - 禁用项浅灰置灰（原生菜单无样式 API 的根治）；Esc = 取消

interface PopupItem {
  id?: string;
  label?: string;
  enabled?: boolean;
  separator?: boolean;
}

function parseItems(): PopupItem[] {
  try {
    const raw = decodeURIComponent(location.hash.replace(/^#/, ''));
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? (value as PopupItem[]) : [];
  } catch {
    return [];
  }
}

function choose(id: string | null): void {
  void window.shellbench.invoke('menu:choose', { id }).catch(() => undefined);
}

const card = document.getElementById('card');
if (card) {
  parseItems().forEach((item, index) => {
    // separator 标记 = "在本条目前画分隔线"（navbar-menu.ts 语义；首项不画）
    if (item.separator && index > 0) {
      const sep = document.createElement('div');
      sep.className = 'sep';
      card.appendChild(sep);
    }
    const row = document.createElement('div');
    const disabled = item.enabled === false;
    row.className = disabled ? 'row disabled' : 'row';
    row.textContent = item.label ?? '';
    row.addEventListener('click', () => {
      if (disabled) return; // 禁用项不结算（样式置灰 + 行为双保险）
      choose(item.id ?? null);
    });
    card.appendChild(row);
  });
}

window.addEventListener('keydown', event => {
  if (event.key === 'Escape') choose(null);
});

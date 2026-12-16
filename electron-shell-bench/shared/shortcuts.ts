// 快捷键组合的匹配（渲染端 Ctrl+T 等本地快捷键用）。
// 组合串格式：'Ctrl+T'、'Ctrl+Shift+P'、'Alt+F4'——修饰键名与 KeyboardEvent 对齐。
// 纯函数，可在 node 环境直测。

export interface ShortcutLikeEvent {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  key: string;
}

interface ParsedShortcut {
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

export function parseShortcut(combo: string): ParsedShortcut | null {
  const parts = combo
    .split('+')
    .map(part => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const parsed: ParsedShortcut = { ctrl: false, meta: false, alt: false, shift: false, key: '' };
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === 'ctrl' || lower === 'control') parsed.ctrl = true;
    else if (lower === 'meta' || lower === 'cmd' || lower === 'command') parsed.meta = true;
    else if (lower === 'alt' || lower === 'option') parsed.alt = true;
    else if (lower === 'shift') parsed.shift = true;
    else parsed.key = part;
  }
  if (!parsed.key) return null;
  return parsed;
}

export function matchesShortcut(event: ShortcutLikeEvent, combo: string): boolean {
  const parsed = parseShortcut(combo);
  if (!parsed) return false;
  const eventKey = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const comboKey = parsed.key.length === 1 ? parsed.key.toLowerCase() : parsed.key;
  return (
    event.ctrlKey === parsed.ctrl &&
    event.metaKey === parsed.meta &&
    event.altKey === parsed.alt &&
    event.shiftKey === parsed.shift &&
    eventKey === comboKey
  );
}

// ── 壳保留键位（方案甲）──
// devtools 快捷键由壳占用（仅 dev 构建生效）；设置页录制用户快捷键时必须
// 拒绝这些键位——冲突在录入时暴露，而不是运行时被壳无声吃掉。
export const RESERVED_SHORTCUTS: readonly string[] = ['F12', 'Ctrl+Shift+I'];

/** 结构化比较（顺序/大小写不敏感）：'ctrl+shift+i' 与 'Ctrl+Shift+I' 等价。 */
export function isReservedShortcut(combo: string): boolean {
  const parsed = parseShortcut(combo);
  if (!parsed) return false;
  return RESERVED_SHORTCUTS.some(reserved => {
    const target = parseShortcut(reserved);
    if (!target) return false;
    return (
      parsed.ctrl === target.ctrl &&
      parsed.meta === target.meta &&
      parsed.alt === target.alt &&
      parsed.shift === target.shift &&
      parsed.key.toLowerCase() === target.key.toLowerCase()
    );
  });
}

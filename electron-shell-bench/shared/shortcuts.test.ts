import { describe, expect, it } from 'vitest';
import { isReservedShortcut, matchesShortcut, parseShortcut } from './shortcuts.ts';

const keyEvent = (
  key: string,
  modifiers: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {},
) => ({
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  key,
  ...modifiers,
});

describe('parseShortcut', () => {
  it('解析组合串', () => {
    expect(parseShortcut('Ctrl+T')).toEqual({
      ctrl: true,
      meta: false,
      alt: false,
      shift: false,
      key: 'T',
    });
    expect(parseShortcut('Ctrl+Shift+P')?.shift).toBe(true);
    expect(parseShortcut('Alt+F4')?.alt).toBe(true);
  });

  it('缺主键返回 null', () => {
    expect(parseShortcut('Ctrl+')).toBeNull();
    expect(parseShortcut('')).toBeNull();
    expect(parseShortcut('Shift')).toBeNull();
  });
});

describe('matchesShortcut', () => {
  it('匹配单键组合（大小写不敏感）', () => {
    expect(matchesShortcut(keyEvent('t', { ctrlKey: true }), 'Ctrl+T')).toBe(true);
    expect(matchesShortcut(keyEvent('T', { ctrlKey: true }), 'Ctrl+t')).toBe(true);
  });

  it('修饰键不齐不匹配', () => {
    expect(matchesShortcut(keyEvent('t'), 'Ctrl+T')).toBe(false);
    expect(matchesShortcut(keyEvent('t', { ctrlKey: true, shiftKey: true }), 'Ctrl+T')).toBe(false);
    expect(matchesShortcut(keyEvent('t', { ctrlKey: true }), 'Ctrl+Shift+T')).toBe(false);
  });

  it('功能键按原样比较', () => {
    expect(matchesShortcut(keyEvent('F12', { ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+F12')).toBe(
      true,
    );
  });

  it('非法组合串永不匹配', () => {
    expect(matchesShortcut(keyEvent('t', { ctrlKey: true }), '')).toBe(false);
    expect(matchesShortcut(keyEvent('t', { ctrlKey: true }), 'Ctrl+')).toBe(false);
  });
});

describe('isReservedShortcut（壳保留键位，方案甲）', () => {
  it('F12 与 Ctrl+Shift+I 被保留（含大小写/顺序等价形式）', () => {
    expect(isReservedShortcut('F12')).toBe(true);
    expect(isReservedShortcut('f12')).toBe(true);
    expect(isReservedShortcut('Ctrl+Shift+I')).toBe(true);
    expect(isReservedShortcut('shift+ctrl+i')).toBe(true);
  });

  it('普通键位不被保留', () => {
    expect(isReservedShortcut('Ctrl+T')).toBe(false);
    expect(isReservedShortcut('Ctrl+Shift+T')).toBe(false);
    expect(isReservedShortcut('F11')).toBe(false);
    expect(isReservedShortcut('Alt+F4')).toBe(false);
  });

  it('非法串不算保留（走各自的校验路径）', () => {
    expect(isReservedShortcut('')).toBe(false);
    expect(isReservedShortcut('Shift')).toBe(false);
  });
});

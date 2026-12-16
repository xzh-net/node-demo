import { describe, expect, it } from 'vitest';
import { matchesShortcut, parseShortcut } from './shortcuts.ts';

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

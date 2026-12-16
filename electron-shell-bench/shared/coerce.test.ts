import { describe, expect, it } from 'vitest';
import { asEnum, asNonEmptyString, asBool, clampNumber } from './coerce.ts';

describe('asEnum', () => {
  it('命中白名单返回原值', () => {
    expect(asEnum('dark', ['light', 'dark'] as const, 'light')).toBe('dark');
  });

  it('未命中回落兜底', () => {
    expect(asEnum('blue', ['light', 'dark'] as const, 'light')).toBe('light');
    expect(asEnum(42, ['light', 'dark'] as const, 'light')).toBe('light');
    expect(asEnum(null, ['light', 'dark'] as const, 'light')).toBe('light');
  });
});

describe('asBool', () => {
  it('只认严格布尔', () => {
    expect(asBool(true, false)).toBe(true);
    expect(asBool(1, false)).toBe(false);
    expect(asBool('true', false)).toBe(false);
    expect(asBool(undefined, true)).toBe(true);
  });
});

describe('clampNumber', () => {
  it('区间内原样返回', () => {
    expect(clampNumber(5, 1, 10, 0)).toBe(5);
  });

  it('越界夹紧', () => {
    expect(clampNumber(99, 1, 10, 0)).toBe(10);
    expect(clampNumber(-3, 1, 10, 0)).toBe(1);
  });

  it('非数字回落', () => {
    expect(clampNumber('5', 1, 10, 0)).toBe(0);
    expect(clampNumber(Number.NaN, 1, 10, 0)).toBe(0);
    expect(clampNumber(Number.POSITIVE_INFINITY, 1, 10, 0)).toBe(0);
  });
});

describe('asNonEmptyString', () => {
  it('trim 后非空才接受', () => {
    expect(asNonEmptyString('  hi  ', 'x')).toBe('hi');
    expect(asNonEmptyString('   ', 'x')).toBe('x');
    expect(asNonEmptyString(7, 'x')).toBe('x');
  });
});

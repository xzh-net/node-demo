// IPC 入参浅校验器：只查形状（类型/枚举/区间），不查语义。
// 深层路径安全（文件路径、URL 资源）由调用方在业务层用专门的校验处理。
// 约定：校验失败一律 throw，消息由 defineHandler 统一加前缀并脱敏。

export function str(input: unknown, name = '参数'): string {
  if (typeof input !== 'string') throw new Error(`${name} 必须是字符串`);
  return input;
}

export function nonEmptyStr(input: unknown, name = '参数'): string {
  const value = str(input, name);
  if (value.trim().length === 0) throw new Error(`${name} 不能为空`);
  return value;
}

export function bool(input: unknown, name = '参数'): boolean {
  if (typeof input !== 'boolean') throw new Error(`${name} 必须是布尔值`);
  return input;
}

export function num(
  input: unknown,
  options: { min?: number; max?: number } = {},
  name = '参数',
): number {
  if (typeof input !== 'number' || !Number.isFinite(input)) {
    throw new Error(`${name} 必须是有限数字`);
  }
  if (options.min !== undefined && input < options.min) {
    throw new Error(`${name} 不能小于 ${options.min}`);
  }
  if (options.max !== undefined && input > options.max) {
    throw new Error(`${name} 不能大于 ${options.max}`);
  }
  return input;
}

export function obj(input: unknown, name = '参数'): Record<string, unknown> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error(`${name} 必须是对象`);
  }
  return input as Record<string, unknown>;
}

export function arr(input: unknown, name = '参数'): unknown[] {
  if (!Array.isArray(input)) throw new Error(`${name} 必须是数组`);
  return input;
}

export function arrayOf<T>(
  input: unknown,
  item: (value: unknown, index: number) => T,
  name = '参数',
): T[] {
  return arr(input, name).map(item);
}

export function enumOf<T extends string>(input: unknown, allowed: readonly T[], name = '参数'): T {
  if (typeof input !== 'string' || !(allowed as readonly string[]).includes(input)) {
    throw new Error(`${name} 必须是 ${allowed.join(' / ')} 之一`);
  }
  return input as T;
}

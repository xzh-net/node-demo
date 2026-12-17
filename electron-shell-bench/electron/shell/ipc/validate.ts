// IPC 入参浅校验器：只查形状（类型/区间），不查语义。
// 深层路径安全（文件路径、URL 资源）由调用方在业务层用专门的校验处理。
// 约定：校验失败一律 throw，消息由 defineHandler 统一加前缀并脱敏。
// （瘦身记录：bool/arr/arrayOf/enumOf 四个零调用项已删除——YAGNI，需要时按同风格补回。）

export function str(input: unknown, name = '参数'): string {
  if (typeof input !== 'string') throw new Error(`${name} 必须是字符串`);
  return input;
}

export function nonEmptyStr(input: unknown, name = '参数'): string {
  const value = str(input, name);
  if (value.trim().length === 0) throw new Error(`${name} 不能为空`);
  return value;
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




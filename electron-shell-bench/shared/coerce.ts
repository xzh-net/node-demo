// 不可信输入的净化原语（coerce = 校验 + 回落）。
// 所有"从磁盘/IPC 进来的数据"都必须经过这些函数回到合法值——
// 这是配置系统的信任边界：坏值不抛错、不透传，一律降级到调用方给的兜底。

/** 字符串必须命中白名单之一，否则回落兜底值。 */
export function asEnum<T extends string>(input: unknown, allowed: readonly T[], fallback: T): T {
  return typeof input === 'string' && (allowed as readonly string[]).includes(input)
    ? (input as T)
    : fallback;
}

/** 严格布尔（0/1、'true' 等一律不认），否则回落。 */
export function asBool(input: unknown, fallback: boolean): boolean {
  return typeof input === 'boolean' ? input : fallback;
}

/** 有限数字夹紧到 [min, max]；非数字回落兜底值。 */
export function clampNumber(input: unknown, min: number, max: number, fallback: number): number {
  if (typeof input !== 'number' || !Number.isFinite(input)) return fallback;
  return Math.min(max, Math.max(min, input));
}

/** 非空字符串才接受（trim 后），否则回落。 */
export function asNonEmptyString(input: unknown, fallback: string): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return fallback;
}

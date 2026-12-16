// 能力接缝（设计文档 §4.6 决议 A）：为未来扩展（AI 测试脚本执行器等）
// 预留的注册表。本期只提供类型与登记，不实现任何能力——
// 目的是未来加能力时只做"注册 + 实现"，不需要改壳内部。

export type CapabilitySetup = () => void;

const registry = new Map<string, CapabilitySetup>();

export function registerCapability(id: string, setup: CapabilitySetup): void {
  if (registry.has(id)) throw new Error(`shellbench: 能力重复注册：${id}`);
  registry.set(id, setup);
}

export function hasCapability(id: string): boolean {
  return registry.has(id);
}

/** 壳就绪后统一激活已登记能力（本期 registry 恒为空，调用为 no-op）。 */
export function activateCapabilities(): void {
  for (const [id, setup] of registry) {
    try {
      setup();
    } catch (error) {
      // 单个能力激活失败不影响其余能力与壳本身
      console.error(`[shellbench] 能力 ${id} 激活失败：`, error);
    }
  }
}

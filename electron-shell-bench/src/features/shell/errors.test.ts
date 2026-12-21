// IPC 拒绝的统一用户反馈（壳级约定）：剥 "Error:" 前缀后弹窗 + 控制台留痕。
// 覆盖：Ctrl+T / 竖栏网页 / 快捷访问新建标签 / TabBar 操作——上限、权限等拒绝都走这里。

import { describe, expect, it, vi } from 'vitest';
import { reportIpcError } from './errors.ts';

describe('reportIpcError', () => {
  it('剥掉 Error: 前缀后弹窗（用户看到干净的业务文案）', () => {
    const alert = vi.fn();
    vi.stubGlobal('window', { alert });
    reportIpcError(new Error('标签数量已达上限（12 个），请先关闭部分标签'));
    expect(alert).toHaveBeenCalledWith('标签数量已达上限（12 个），请先关闭部分标签');
    vi.unstubAllGlobals();
  });

  it('非 Error 值原样 String 化，不抛', () => {
    const alert = vi.fn();
    vi.stubGlobal('window', { alert });
    expect(() => reportIpcError('plain failure')).not.toThrow();
    expect(alert).toHaveBeenCalledWith('plain failure');
    vi.unstubAllGlobals();
  });
});

// 设置搜索 catalog 登记完整性（开发规范"新增控件必须登记，否则搜不到"的回归锁）：
// labels 来自 categories.tsx 实际渲染的控件——登记缺失时此表是唯一发现途径。

import { describe, expect, it } from 'vitest';
import { SETTINGS_CATALOG, searchCatalog } from './settingsCatalog.ts';

describe('settingsCatalog 登记完整性', () => {
  it('categories.tsx 已存在的控件均有精确 label 登记', () => {
    const required = [
      '保存时格式化', // editor
      '行内 blame', // editor
      '终端字号', // terminal
      '数据文件夹', // data
      '检查更新', // about（区别于 application 的"自动检查更新"开关）
    ];
    for (const label of required) {
      expect(
        SETTINGS_CATALOG.some(entry => entry.label === label),
        `catalog 缺少登记：${label}`,
      ).toBe(true);
    }
  });

  it('按控件名搜索能命中（端到端检索路径）', () => {
    for (const label of ['保存时格式化', '行内 blame', '终端字号', '数据文件夹', '检查更新']) {
      expect(searchCatalog(label).length, `搜不到：${label}`).toBeGreaterThan(0);
    }
  });
});

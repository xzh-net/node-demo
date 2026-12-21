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
    ];
    for (const label of required) {
      expect(
        SETTINGS_CATALOG.some(entry => entry.label === label),
        `catalog 缺少登记：${label}`,
      ).toBe(true);
    }
  });

  it('按控件名搜索能命中（端到端检索路径）', () => {
    for (const label of ['保存时格式化', '行内 blame', '终端字号', '数据文件夹']) {
      expect(searchCatalog(label).length, `搜不到：${label}`).toBeGreaterThan(0);
    }
  });

  it('已移除控件不再登记（D18：搜索引擎选项与关于页检查更新随控件退役）', () => {
    expect(SETTINGS_CATALOG.some(entry => entry.label === '搜索引擎')).toBe(false);
    expect(SETTINGS_CATALOG.some(entry => entry.label === '检查更新')).toBe(false);
    // 搜索仍可命中「自动检查更新」（真实开关，子串包含），但不得出现精确同名条目
    expect(searchCatalog('检查更新').some(entry => entry.label === '检查更新')).toBe(false);
  });
});

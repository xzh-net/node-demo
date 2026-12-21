import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  mergeSettingsPatch,
  parseSettingsFile,
  sanitizeSettings,
  SETTINGS_VERSION,
} from './settings.ts';

describe('sanitizeSettings（信任边界）', () => {
  it('合法输入原样通过（全分区）', () => {
    const valid = {
      version: SETTINGS_VERSION,
      appearance: { theme: 'dark' },
      window: { closeBehavior: 'tray' },
      update: { autoCheck: false },
      browser: { homepage: 'https://example.org/path', maxTabs: 8 },
      shortcuts: { newTab: 'Ctrl+Shift+T' },
    };
    expect(sanitizeSettings(valid)).toEqual(valid);
  });

  it('未知字段被丢弃', () => {
    const result = sanitizeSettings({
      version: 1,
      appearance: { theme: 'light', evil: 'payload' },
      hacker: { nested: true },
    });
    expect(result).toEqual({
      ...DEFAULT_SETTINGS,
      appearance: { theme: 'light' },
    });
    expect('evil' in result.appearance).toBe(false);
    expect('hacker' in result).toBe(false);
  });

  it('坏枚举回落到基准值', () => {
    const result = sanitizeSettings({ appearance: { theme: 'rainbow' } });
    expect(result.appearance.theme).toBe(DEFAULT_SETTINGS.appearance.theme);
  });

  it('非对象输入回退默认', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('garbage')).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings([1, 2, 3])).toEqual(DEFAULT_SETTINGS);
  });

  it('遗留值迁移：auto→system、quit→exit', () => {
    const result = sanitizeSettings({
      appearance: { theme: 'auto' },
      window: { closeBehavior: 'quit' },
    });
    expect(result.appearance.theme).toBe('system');
    expect(result.window.closeBehavior).toBe('exit');
  });

  it('首页只认 http/https，非法回落', () => {
    expect(sanitizeSettings({ browser: { homepage: 'ftp://x.example/' } }).browser.homepage).toBe(
      DEFAULT_SETTINGS.browser.homepage,
    );
    expect(
      sanitizeSettings({ browser: { homepage: 'javascript:alert(1)' } }).browser.homepage,
    ).toBe(DEFAULT_SETTINGS.browser.homepage);
    expect(
      sanitizeSettings({ browser: { homepage: 'not a url' } }).browser.homepage,
    ).toBe(DEFAULT_SETTINGS.browser.homepage);
    expect(sanitizeSettings({ browser: { homepage: 'https://ok.example/' } }).browser.homepage).toBe(
      'https://ok.example/',
    );
  });

  it('homepage 空串保留 = 空白新标签页（D13）', () => {
    expect(sanitizeSettings({ browser: { homepage: '' } }).browser.homepage).toBe('');
  });

  it('example.com 不由 sanitize 改写（一次性迁移职责已移交 parseSettingsFile）', () => {
    // sanitize 只做形状净化；旧默认 example.com 的改写由读盘时按文件版本触发（v2 一次性迁移）
    expect(sanitizeSettings({ browser: { homepage: 'https://example.com/' } }).browser.homepage).toBe(
      'https://example.com/',
    );
    expect(sanitizeSettings({ browser: { homepage: 'https://example.com' } }).browser.homepage).toBe(
      'https://example.com/',
    );
  });

  it('maxTabs 夹紧到 [1, 30]', () => {
    expect(sanitizeSettings({ browser: { maxTabs: 999 } }).browser.maxTabs).toBe(30);
    expect(sanitizeSettings({ browser: { maxTabs: 0 } }).browser.maxTabs).toBe(1);
    expect(sanitizeSettings({ browser: { maxTabs: 'x' } }).browser.maxTabs).toBe(
      DEFAULT_SETTINGS.browser.maxTabs,
    );
  });

  it('保留键兜底：绕过 UI 写入 F12 也回落默认', () => {
    expect(sanitizeSettings({ shortcuts: { newTab: 'F12' } }).shortcuts.newTab).toBe(
      DEFAULT_SETTINGS.shortcuts.newTab,
    );
    expect(
      sanitizeSettings({ shortcuts: { newTab: 'ctrl+shift+i' } }).shortcuts.newTab,
    ).toBe(DEFAULT_SETTINGS.shortcuts.newTab);
    expect(sanitizeSettings({ shortcuts: { newTab: 'Ctrl+G' } }).shortcuts.newTab).toBe('Ctrl+G');
  });
});

describe('mergeSettingsPatch（分区浅合并）', () => {
  it('只合并补丁出现的分区', () => {
    const merged = mergeSettingsPatch(DEFAULT_SETTINGS, { appearance: { theme: 'dark' } });
    expect(merged.appearance.theme).toBe('dark');
    expect(merged.window).toEqual(DEFAULT_SETTINGS.window);
    expect(merged.browser).toEqual(DEFAULT_SETTINGS.browser);
  });

  it('未出现的分区保持原值', () => {
    const base = sanitizeSettings({
      appearance: { theme: 'dark' },
      window: { closeBehavior: 'tray' },
    });
    const merged = mergeSettingsPatch(base, {});
    expect(merged).toEqual(base);
  });
});

describe('parseSettingsFile（读盘 + 一次性迁移，v2）', () => {
  it('旧版本文件（version < SETTINGS_VERSION）的 example.com 迁移为空白', () => {
    const legacy = JSON.stringify({
      version: 1,
      browser: { homepage: 'https://example.com/' },
    });
    expect(parseSettingsFile(legacy).browser.homepage).toBe('');
  });

  it('无 version 字段的更老文件按旧版处理（同样触发迁移）', () => {
    const ancient = JSON.stringify({ browser: { homepage: 'https://example.com/' } });
    expect(parseSettingsFile(ancient).browser.homepage).toBe('');
  });

  it('当前版本文件保留显式 example.com（迁移只跑一次，用户输入不被静默重置）', () => {
    const current = JSON.stringify({
      version: SETTINGS_VERSION,
      browser: { homepage: 'https://example.com/' },
    });
    expect(parseSettingsFile(current).browser.homepage).toBe('https://example.com/');
  });

  it('版本高于当前（降级场景）不迁移', () => {
    const future = JSON.stringify({
      version: SETTINGS_VERSION + 1,
      browser: { homepage: 'https://example.com/' },
    });
    expect(parseSettingsFile(future).browser.homepage).toBe('https://example.com/');
  });

  it('旧版本文件的正常值不受迁移影响', () => {
    const legacy = JSON.stringify({
      version: 1,
      browser: { homepage: 'https://ok.example/' },
    });
    expect(parseSettingsFile(legacy).browser.homepage).toBe('https://ok.example/');
  });
});

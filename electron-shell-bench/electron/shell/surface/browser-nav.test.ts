import { describe, expect, it } from 'vitest';
import { normalizeAddress } from './browser-nav.ts';

describe('normalizeAddress（地址归一化）', () => {
  it('带 scheme 的 http/https 原样规范化', () => {
    expect(normalizeAddress('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(normalizeAddress('http://example.com')).toBe('http://example.com/');
  });

  it('危险/无关 scheme 一律拒绝', () => {
    expect(normalizeAddress('file:///etc/passwd')).toBeNull();
    expect(normalizeAddress('javascript:alert(1)')).toBeNull();
    expect(normalizeAddress('ftp://x.example/')).toBeNull();
  });

  it('裸公网域名补 https', () => {
    expect(normalizeAddress('example.com')).toBe('https://example.com');
    expect(normalizeAddress('example.com/path')).toBe('https://example.com/path');
    expect(normalizeAddress('sub.example.com:8443')).toBe('https://sub.example.com:8443');
  });

  it('本地地址补 http（测试台常见：本地 web 应用）', () => {
    expect(normalizeAddress('localhost:3000')).toBe('http://localhost:3000');
    expect(normalizeAddress('127.0.0.1:8080/app')).toBe('http://127.0.0.1:8080/app');
    expect(normalizeAddress('192.168.1.10')).toBe('http://192.168.1.10');
  });

  it('含空格 → 搜索词', () => {
    expect(normalizeAddress('electron ipc 概念')).toContain(
      'https://www.bing.com/search?q=electron%20ipc%20',
    );
  });

  it('空输入 → null', () => {
    expect(normalizeAddress('')).toBeNull();
    expect(normalizeAddress('   ')).toBeNull();
  });

  it('非域名单词 → 搜索词', () => {
    expect(normalizeAddress('hello')).toContain('https://www.bing.com/search?q=hello');
  });
});

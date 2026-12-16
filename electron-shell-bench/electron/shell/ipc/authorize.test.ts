import { afterEach, describe, expect, it } from 'vitest';
import { clearTrustedEntry, isAuthorizedSender, setTrustedEntryUrl } from './authorize.ts';

afterEach(() => {
  clearTrustedEntry();
});

describe('IPC 发送方鉴权', () => {
  it('入口未固定时放行（boot 窗口期 fail-open）', () => {
    expect(isAuthorizedSender(undefined)).toBe(true);
    expect(isAuthorizedSender('http://evil.example/steal')).toBe(true);
  });

  it('固定后：同 origin 同 pathname 放行（hash/query 不影响）', () => {
    setTrustedEntryUrl('http://localhost:5173/index.html');
    expect(isAuthorizedSender('http://localhost:5173/index.html')).toBe(true);
    expect(isAuthorizedSender('http://localhost:5173/index.html#/about?q=1')).toBe(true);
  });

  it('固定后：不同 pathname / origin 拒绝', () => {
    setTrustedEntryUrl('http://localhost:5173/index.html');
    expect(isAuthorizedSender('http://localhost:5173/other.html')).toBe(false);
    expect(isAuthorizedSender('http://evil.example/index.html')).toBe(false);
    expect(isAuthorizedSender('https://localhost:5173/index.html')).toBe(false);
  });

  it('固定后：缺 URL / 非法 URL 一律拒绝（fail-closed）', () => {
    setTrustedEntryUrl('http://localhost:5173/index.html');
    expect(isAuthorizedSender(undefined)).toBe(false);
    expect(isAuthorizedSender('')).toBe(false);
    expect(isAuthorizedSender('not a url')).toBe(false);
  });

  it('file:// 入口（生产形态）按 pathname 比对', () => {
    setTrustedEntryUrl('file:///D:/app/dist/index.html');
    expect(isAuthorizedSender('file:///D:/app/dist/index.html#/about')).toBe(true);
    expect(isAuthorizedSender('file:///D:/app/dist/other.html')).toBe(false);
  });

  it('非法入口 URL 视同未固定', () => {
    setTrustedEntryUrl('::::');
    expect(isAuthorizedSender('http://anywhere.example/')).toBe(true);
  });
});

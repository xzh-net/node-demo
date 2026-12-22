import { afterEach, describe, expect, it } from 'vitest';
import {
  addTrustedPathname,
  clearTrustedEntry,
  isAuthorizedSender,
  setTrustedEntryUrl,
} from './authorize.ts';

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

  // D23 自绘菜单弹窗：popup.html 是我们自己的应用文档，需登记后放行（同 origin 前提不变）。
  // 登记的是**完整 pathname**——运行时用 new URL(相对名, 入口URL).pathname 派生
  // （file:// 得 /D:/.../menu-popup.html，shellbench:// 得 /menu-popup.html）。
  it('登记的额外应用文档放行（menu-popup.html），未登记的同 origin 文档仍拒绝', () => {
    const entry = 'file:///D:/app/dist/index.html';
    setTrustedEntryUrl(entry);
    addTrustedPathname(new URL('menu-popup.html', entry).pathname);
    expect(isAuthorizedSender('file:///D:/app/dist/menu-popup.html#items=%5B%5D')).toBe(true);
    expect(isAuthorizedSender('file:///D:/app/dist/evil.html')).toBe(false); // 未登记仍 fail-closed
    expect(isAuthorizedSender('file:///D:/app/dist/menu-popup.html/../evil.html')).toBe(false);
  });

  it('额外 pathname 不豁免 origin（同 path 异 origin 拒绝）', () => {
    const entry = 'file:///D:/app/dist/index.html';
    setTrustedEntryUrl(entry);
    addTrustedPathname(new URL('menu-popup.html', entry).pathname);
    expect(isAuthorizedSender('https://evil.example/menu-popup.html')).toBe(false);
    expect(isAuthorizedSender('file:///evil/dist/menu-popup.html')).toBe(false);
  });

  it('清除信任基准时连同额外 pathname 一并清除', () => {
    const entry = 'file:///D:/app/dist/index.html';
    setTrustedEntryUrl(entry);
    addTrustedPathname(new URL('menu-popup.html', entry).pathname);
    clearTrustedEntry();
    expect(isAuthorizedSender('file:///D:/app/dist/menu-popup.html')).toBe(true); // 回 boot 期语义
    setTrustedEntryUrl(entry);
    expect(isAuthorizedSender('file:///D:/app/dist/menu-popup.html')).toBe(false); // 额外登记已清
  });
});

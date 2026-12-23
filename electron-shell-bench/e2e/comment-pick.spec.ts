// e2e：D21 元素选择添加评论（占位）——注入脚本在页面主世界自治，
// 行为用合成事件驱动（mousemove/click/keydown 直接 dispatch 进视图）；
// 快捷键走 sendInputEvent → before-input-event（与真实输入同管道）。

import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';
import { waitForMainWindow } from './helpers.ts';

const PAGE = `<html><head><title>目标页</title></head><body>
<h1 id="t" style="position:fixed;left:120px;top:140px;width:240px;height:64px;margin:0">目标元素</h1>
<div id="edge" style="position:fixed;right:0;top:60px;width:90px;height:70px;background:#f59e0b"></div>
</body></html>`;

test('元素选择：按钮/提示 → 注入 → 悬停高亮 → 点选弹评论框（占位）→ 快捷键与 Esc 清理', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-pick-'));
  const server = createServer((_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(PAGE);
  });
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    const app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
    });
    const window = await waitForMainWindow(app);

    // 视图内执行（注入脚本的行为断言都发生在页面世界）
    const viewEval = <T>(code: string): Promise<T> =>
      app.evaluate(
        ({ BrowserWindow }, c) => {
          const main = BrowserWindow.getAllWindows().find(w =>
            w.webContents.getURL().includes('shellbench://'),
          );
          const view = main?.contentView.children.find(
            child => (child as { webContents?: unknown }).webContents !== undefined,
          ) as
            | { webContents: { executeJavaScript(script: string): Promise<unknown> } }
            | undefined;
          if (!view) throw new Error('无 web 视图');
          return view.webContents.executeJavaScript(c as string);
        },
        code,
      ) as Promise<T>;

    await invokeOn(window, 'browser:navigate', { url: `localhost:${port}` });
    await expect.poll(() => window.getByLabel('地址栏').inputValue()).toBe(`http://localhost:${port}/`);

    // ① 按钮存在，悬浮提示 = 用户截图（文案 + CTRL/SHIFT/C 键帽）
    const button = window.getByRole('button', { name: '选择要评论的元素' });
    await expect(button).toBeEnabled();
    await button.hover();
    const tooltip = window.getByRole('tooltip');
    await expect(tooltip).toContainText('选择要评论的元素');
    for (const key of ['CTRL', 'SHIFT', 'C']) {
      await expect(tooltip.getByText(key, { exact: true })).toBeVisible();
    }

    // ② 点按钮 → 注入选择器（页面侧 __sbPick 就位）
    await button.click();
    await expect.poll(() => viewEval<boolean>('!!window.__sbPick')).toBe(true);

    // ③ 悬停目标元素（合成 mousemove）→ 高亮 + tag 尺寸标签
    // 派发与读取必须同一 evaluate 原子完成——两段式之间若插入 scroll/重排事件，
    // 会触发 hide() 造成偶发假败（全量跑挂/单跑过的实测教训）
    const hover = await viewEval<{ hl: string; label: string }>(
      `(() => { const r = document.getElementById('t').getBoundingClientRect();
         window.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true }));
         const e = document.getElementById('sb-pick-hl');
         const l = document.getElementById('sb-pick-label');
         return { hl: e ? e.style.display : 'missing', label: l ? l.textContent : '' }; })()`,
    );
    expect(hover.hl).toBe('block');
    expect(hover.label).toContain('h1');

    // ④ 点选（合成 click，同原子模式）→ 评论框（2026-12-22 截图样式）
    await viewEval(
      `(() => { const r = document.getElementById('t').getBoundingClientRect();
         window.dispatchEvent(new MouseEvent('click', { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true })); })()`,
    );
    const box = await viewEval<{ sel: string; hasInput: boolean; okTitle: string; buttons: number }>(
      `(() => { const b = document.getElementById('sb-pick-box');
         if (!b) return { sel: 'missing', hasInput: false, okTitle: '', buttons: 0 };
         const sel = b.querySelector('.sb-sel');
         const ok = b.querySelector('.sb-ok');
         return { sel: sel ? sel.textContent : '', hasInput: !!b.querySelector('input'),
           okTitle: ok ? ok.title : '', buttons: b.querySelectorAll('button').length }; })()`,
    );
    expect(box.sel).toBe('#t'); // 头部 = 元素选择器（#id 优先，monospace 展示）
    expect(box.hasInput).toBe(true); // 单行输入（截图样式）
    expect(box.okTitle).toBe('占位，待业务接入'); // ✓ 占位（评论功能不做）
    expect(box.buttons).toBe(1); // 仅 ✓（截图无取消/文字确定按钮）
    // 选择浮层已隐去（评论框阶段不再高亮）
    expect(
      await viewEval<string>(
        `document.getElementById('sb-pick-hl').style.display`,
      ),
    ).toBe('none');

    // ⑤ 评论框输入是本地状态（uncontrolled，值保留在 DOM）
    expect(
      await viewEval<string>(
        `(() => { const inp = document.querySelector('#sb-pick-box input');
           if (!inp) return 'no-input';
           const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
           set.call(inp, '999');
           inp.dispatchEvent(new Event('input', { bubbles: true }));
           return inp.value; })()`,
      ),
    ).toBe('999');

    // ⑥ ✓（占位）→ 关闭并全清理
    await viewEval(`(() => { const ok = document.querySelector('#sb-pick-box .sb-ok'); if (ok) ok.click(); })()`);
    await expect.poll(() => viewEval<boolean>('!!window.__sbPick')).toBe(false);
    expect(
      await viewEval<boolean>(
        `!document.getElementById('sb-pick-box') && !document.documentElement.hasAttribute('data-sb-pick')`,
      ),
    ).toBe(true);

    // ⑥b 右缘防遮挡（截图裁定）：右缘元素点选 → 弹框必须完整落在视口内
    await invokeOn(window, 'comment:toggle-pick');
    await expect.poll(() => viewEval<boolean>('!!window.__sbPick')).toBe(true);
    const edgeBox = await viewEval<{ ok: boolean; rect: string }>(
      `(() => { const e = document.getElementById('edge'); const r = e.getBoundingClientRect();
         window.dispatchEvent(new MouseEvent('click', { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
         const b = document.getElementById('sb-pick-box');
         if (!b) return { ok: false, rect: 'missing' };
         const br = b.getBoundingClientRect();
         const inside = br.left >= 0 && br.top >= 0 && br.right <= window.innerWidth && br.bottom <= window.innerHeight;
         return { ok: inside, rect: JSON.stringify({ l: Math.round(br.left), r: Math.round(br.right), iw: window.innerWidth }) }; })()`,
    );
    expect(edgeBox.ok).toBe(true); // 不被右/下缘裁切（实测尺寸翻转/钳制）
    await viewEval(`(() => { const ok = document.querySelector('#sb-pick-box .sb-ok'); if (ok) ok.click(); })()`);
    await expect.poll(() => viewEval<boolean>('!!window.__sbPick')).toBe(false);

    // ⑦ Ctrl+Shift+C（sendInputEvent → before-input-event 同管道）→ 再次进入选择态
    await app.evaluate(({ BrowserWindow }) => {
      const main = BrowserWindow.getAllWindows().find(w =>
        w.webContents.getURL().includes('shellbench://'),
      );
      const view = main?.contentView.children.find(
        child => (child as { webContents?: unknown }).webContents !== undefined,
      ) as { webContents: { sendInputEvent(e: Record<string, unknown>): void } } | undefined;
      view?.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'C', modifiers: ['control', 'shift'] });
      view?.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'C', modifiers: ['control', 'shift'] });
    });
    await expect.poll(() => viewEval<boolean>('!!window.__sbPick')).toBe(true);

    // ⑧ Esc → 全清理（不留浮层/样式/状态）
    await viewEval(
      `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
    );
    await expect.poll(() => viewEval<boolean>('!!window.__sbPick')).toBe(false);
    expect(
      await viewEval<boolean>(
        `!document.getElementById('sb-pick-hl') && !document.getElementById('sb-pick-label') && !document.documentElement.hasAttribute('data-sb-pick')`,
      ),
    ).toBe(true);

    // ⑨ 空白标签（无视图地址）→ 按钮禁用
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '网页' }).click();
    await expect(window.getByTestId('recent-panel')).toBeVisible();
    await expect(button).toBeDisabled();

    await app.close();
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test('严格 CSP 站点（style-src self）：注入样式经主进程 insertCSS 生效不被拦', async () => {
  // 封板审计修复②的回归锁：2026-12-22/23 实测——页面 <style> 与空<style>+insertRule
  // 在严格 style-src 下均被拦、adoptedStylesheets API 已不存在；主进程 insertCSS
  // 浏览器侧注入可用（属性开关 html[data-sb-pick]）。此用例红→绿锁死该结论。
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-pick-csp-'));
  const server = createServer((_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self'; script-src 'self'",
    );
    res.end(
      `<html><head><title>严格CSP</title></head><body><h1 id="t">目标元素</h1></body></html>`,
    );
  });
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    const app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
    });
    const window = await waitForMainWindow(app);
    const viewEval = <T>(code: string): Promise<T> =>
      app.evaluate(
        ({ BrowserWindow }, c) => {
          const main = BrowserWindow.getAllWindows().find(w =>
            w.webContents.getURL().includes('shellbench://'),
          );
          const view = main?.contentView.children.find(
            child => (child as { webContents?: unknown }).webContents !== undefined,
          ) as { webContents: { executeJavaScript(script: string): Promise<unknown> } } | undefined;
          if (!view) throw new Error('无 web 视图');
          return view.webContents.executeJavaScript(c as string);
        },
        code,
      ) as Promise<T>;

    await invokeOn(window, 'browser:navigate', { url: `localhost:${port}` });
    await expect.poll(() => window.getByLabel('地址栏').inputValue()).toBe(`http://localhost:${port}/`);
    await invokeOn(window, 'comment:toggle-pick');
    await expect
      .poll(() =>
        viewEval<boolean>('!!window.__sbPick').catch(() => false),
      )
      .toBe(true);

    // 注入 sheet 生效：高亮轮廓 = 我们的蓝（<style> 被拦时为 currentcolor 默认，此断言红）
    const hover = await viewEval<{ hl: string; outline: string }>(
      `(() => { const t = document.getElementById('t'); const r = t.getBoundingClientRect();
         window.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + r.width/2, clientY: r.top + r.height/2, bubbles: true }));
         const e = document.getElementById('sb-pick-hl');
         const cs = e ? getComputedStyle(e) : null;
         return { hl: e ? e.style.display : 'missing', outline: cs ? cs.outlineColor : '' }; })()`,
    );
    expect(hover.hl).toBe('block');
    expect(hover.outline).toBe('rgb(37, 99, 235)'); // 注入 sheet 的 #2563eb

    // 评论框：border-radius 来自注入 sheet（被拦时 0px）
    const box = await viewEval<{ radius: string; sel: string }>(
      `(() => { const t = document.getElementById('t'); const r = t.getBoundingClientRect();
         window.dispatchEvent(new MouseEvent('click', { clientX: r.left + r.width/2, clientY: r.top + r.height/2, bubbles: true, cancelable: true }));
         const b = document.getElementById('sb-pick-box');
         if (!b) return { radius: 'missing', sel: '' };
         return { radius: getComputedStyle(b).borderTopLeftRadius, sel: b.querySelector('.sb-sel')?.textContent ?? '' }; })()`,
    );
    expect(box.sel).toBe('#t');
    expect(box.radius).toBe('10px'); // PICK_CSS 卡片圆角（D22 样式）
    expect(
      await viewEval<boolean>(`document.documentElement.hasAttribute('data-sb-pick')`),
    ).toBe(true); // 作用域开关在（样式经 insertCSS 生效的前提）

    // Esc 清理 → 属性开关摘除（样式即时失效）
    await viewEval(
      `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
    );
    await expect
      .poll(() => viewEval<boolean>(`document.documentElement.hasAttribute('data-sb-pick')`))
      .toBe(false);

    await app.close();
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

function invokeOn(
  page: import('@playwright/test').Page,
  channel: string,
  ...args: unknown[]
): Promise<Record<string, unknown>> {
  return page.evaluate(
    ([targetChannel, targetArgs]) => {
      const shellbench = (window as unknown as {
        shellbench: { invoke(c: string, ...a: unknown[]): Promise<Record<string, unknown>> };
      }).shellbench;
      return shellbench.invoke(targetChannel as string, ...(targetArgs as unknown[]));
    },
    [channel, args],
  );
}

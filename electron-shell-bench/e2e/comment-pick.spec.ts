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

    // ④ 点选（合成 click，同原子模式）→ 截获点击、退出选择态、弹评论框
    await viewEval(
      `(() => { const r = document.getElementById('t').getBoundingClientRect();
         window.dispatchEvent(new MouseEvent('click', { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true })); })()`,
    );
    const box = await viewEval<{ cap: string; buttons: string[]; title: string }>(
      `(() => { const b = document.getElementById('sb-pick-box');
         if (!b) return { cap: 'missing', buttons: [], title: '' };
         return {
           cap: b.querySelector('.sb-cap').textContent,
           buttons: Array.from(b.querySelectorAll('button')).map(x => x.textContent),
           title: b.querySelector('button.primary').title,
         }; })()`,
    );
    expect(box.cap).toContain('h1');
    expect(box.buttons).toEqual(['取消', '确定']);
    expect(box.title).toBe('占位，待业务接入'); // 评论功能不做（用户裁定）
    // 选择浮层已隐去（评论框阶段不再高亮）
    expect(
      await viewEval<string>(
        `document.getElementById('sb-pick-hl').style.display`,
      ),
    ).toBe('none');

    // ⑤ 评论框输入是本地状态（uncontrolled，值保留在 DOM）
    expect(
      await viewEval<string>(
        `(() => { const ta = document.querySelector('#sb-pick-box textarea');
           const set = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
           set.call(ta, '一条备注');
           ta.dispatchEvent(new Event('input', { bubbles: true }));
           return ta.value; })()`,
      ),
    ).toBe('一条备注');

    // ⑥ 确定（占位）→ 关闭并全清理
    await viewEval(`document.querySelector('#sb-pick-box button.primary').click()`);
    await expect.poll(() => viewEval<boolean>('!!window.__sbPick')).toBe(false);
    expect(
      await viewEval<boolean>(
        `!document.getElementById('sb-pick-box') && !document.getElementById('sb-pick-style')`,
      ),
    ).toBe(true);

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
        `!document.getElementById('sb-pick-hl') && !document.getElementById('sb-pick-label') && !document.getElementById('sb-pick-style')`,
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

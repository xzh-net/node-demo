// e2e：真终端（D12）——竖栏点开新标签、node-pty 输出到达 xterm、重复点击开多个、可关闭。
// 本 spec 同时验证 @homebridge/node-pty-prebuilt-multiarch 在 Electron ABI 下可加载
// （加载失败 = spawn 无输出 → 下方轮询超时暴露）。

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';
import { waitForMainWindow } from './helpers.ts';

test('终端：竖栏开新标签、xterm 收到 shell 输出、可多开可关闭', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-term-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    const rail = window.locator('nav[data-testid="rail"]');

    // 数据采集器先于点击挂上（首屏 banner 字节不丢；失败时 buf=0 → 主进程/事件层，buf>0 → xterm 层）
    await window.evaluate(() => {
      const target = window as unknown as { __termBuf?: string };
      target.__termBuf = '';
      const w = window as unknown as {
        shellbench: { on(channel: string, cb: (payload: unknown) => void): () => void };
      };
      w.shellbench.on('term:data', payload => {
        target.__termBuf += (payload as { data: string }).data;
      });
    });
    const probe = (): Promise<{ buf: number; rows: number }> =>
      window.evaluate(() => ({
        buf: ((window as unknown as { __termBuf?: string }).__termBuf ?? '').length,
        rows: document.querySelector('.xterm-rows')?.textContent?.trim().length ?? -1,
      }));

    await expect(window.getByRole('tab')).toHaveCount(2); // 工作台 + 设置

    // 点竖栏「终端」→ 新标签（每次点击开一个）
    await rail.getByRole('button', { name: '终端' }).click();
    await expect(window.getByRole('tab')).toHaveCount(3);
    await expect(window.getByRole('tab').filter({ hasText: '终端' })).toHaveCount(1);

    // xterm 呈现 + pty 输出两段验证（见上：失败值即分层诊断）
    await expect(window.locator('[data-testid^="terminal-"]')).toBeVisible();
    await expect(window.locator('.xterm')).toBeVisible();

    // 自动聚焦（修复"打开终端不好用"）：打开即聚焦 xterm，无需先点击即可打字
    const autoFocused = await window.evaluate(() => {
      const el = document.activeElement;
      return !!el && typeof el.closest === 'function' && !!el.closest('.xterm');
    });
    expect(autoFocused).toBe(true);

    // 首屏渲染不等交互：数据到达后 rows 应在短时间内填充（帧握手 + 自愈修复的回归锁）
    await expect.poll(async () => (await probe()).buf, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await probe()).rows, { timeout: 8_000 }).toBeGreaterThan(0);

    // 输入回环（剪贴板断言，不依赖 rows 渲染时机）：echo | clip → 主进程读剪贴板
    await window.keyboard.type('echo shellbench-ok | clip\r');
    let clip = '';
    for (let i = 0; i < 20 && !clip.includes('shellbench-ok'); i++) {
      await new Promise(resolve => setTimeout(resolve, 500));
      clip = await app.evaluate(({ clipboard }) => clipboard.readText());
    }
    expect(clip).toContain('shellbench-ok');

    // 再点 → 第二个终端（term-N 独立 pty）
    await rail.getByRole('button', { name: '终端' }).click();
    await expect(window.getByRole('tab').filter({ hasText: '终端' })).toHaveCount(2);

    // 关闭一个终端标签（走 tabs:close → 主进程杀 pty）
    await window
      .getByRole('tab')
      .filter({ hasText: '终端' })
      .last()
      .getByRole('button')
      .click();
    await expect(window.getByRole('tab').filter({ hasText: '终端' })).toHaveCount(1);
  } finally {
    await app.close();
  }
});

// e2e：真终端（D12）——竖栏点开新标签、node-pty 输出到达 xterm、重复点击开多个、可关闭。
// 本 spec 同时验证 @homebridge/node-pty-prebuilt-multiarch 在 Electron ABI 下可加载
// （加载失败 = spawn 无输出 → 下方轮询超时暴露）。

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';
import { waitForMainWindow } from './helpers.ts';

// 主题适配回归（D15）：settings:update 切主题 → 容器底色类同步切换；
// viewport 恒为透明（index.css 覆盖——xterm v6 不把主题底写进 viewport），底色由容器提供。
test('终端背景随主题切换：容器类与 xterm viewport 背景同步', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-termtheme-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    const rail = window.locator('nav[data-testid="rail"]');
    await rail.getByRole('button', { name: '终端' }).click();
    await expect(window.locator('.xterm')).toBeVisible();

    const read = (): Promise<{ container: string; viewportBg: string | null }> =>
      window.evaluate(() => ({
        container: document.querySelector('[data-testid^="terminal-"]')?.className ?? '',
        viewportBg: document.querySelector('.xterm-viewport')
          ? getComputedStyle(document.querySelector('.xterm-viewport') as Element).backgroundColor
          : null,
      }));
    const setTheme = (value: string): Promise<unknown> =>
      window.evaluate(
        theme =>
          (
            window as unknown as {
              shellbench: { invoke(channel: string, patch: unknown): Promise<unknown> };
            }
          ).shellbench.invoke('settings:update', { appearance: { theme } }),
        value,
      );

    // 深色：容器 bg-graphite（#1E2A38），viewport 透明让容器底色透出（xterm v6 不写主题底）
    await setTheme('dark');
    await expect.poll(async () => (await read()).container).toContain('bg-graphite');
    await expect.poll(async () => (await read()).viewportBg).toBe('rgba(0, 0, 0, 0)');

    // 浅色：容器 bg-mist（#F4F6F9），viewport 依旧透明
    await setTheme('light');
    await expect.poll(async () => (await read()).container).toContain('bg-mist');
    await expect.poll(async () => (await read()).viewportBg).toBe('rgba(0, 0, 0, 0)');
  } finally {
    await app.close();
  }
});

// 布局回归（用户报告：点终端后 feature 页没让位，终端被挤到内容区最底部）：
// 激活终端标签 = 内容区归终端独占——上一个 feature 页必须隐藏，main 不得出现纵向堆叠。
test('终端激活时内容区只显示终端：feature 页让位、终端贴顶、无堆叠', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-termlayout-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    const rail = window.locator('nav[data-testid="rail"]');

    await rail.getByRole('button', { name: '终端' }).click();
    await expect(window.locator('[data-testid^="terminal-"]')).toBeVisible();

    const layout = await window.evaluate(() => {
      const main = document.querySelector('main');
      if (!main) return null;
      const mr = main.getBoundingClientRect();
      const term = document.querySelector('[data-testid^="terminal-"]');
      const tr = term?.getBoundingClientRect();
      return {
        // 无堆叠：内容区不应有超出一屏的纵向溢出（feature 页 + 终端上下叠放 = 滚动条出现）
        noStack: main.scrollHeight <= main.clientHeight + 1,
        // 终端贴顶：整块落在内容区可视矩形内（被挤到下面时 top 会低于内容区顶部）
        termInViewport:
          !!tr && tr.top >= mr.top - 1 && tr.bottom <= mr.bottom + 1 && tr.height > 0,
        // 兄弟节点显隐：非终端的 page wrapper 必须 display:none
        pageWrappers: Array.from(main.children)
          .filter(el => !el.querySelector('[data-testid^="terminal-"]'))
          .map(el => getComputedStyle(el).display),
      };
    });
    expect(layout).not.toBeNull();
    expect(layout?.pageWrappers.length).toBeGreaterThan(0);
    expect(layout?.pageWrappers.every(d => d === 'none')).toBe(true); // 所有 feature 页让位
    expect(layout?.noStack).toBe(true);
    expect(layout?.termInViewport).toBe(true);

    // 回归：切回工作台标签，feature 页恢复显示（修复不破坏正常切换）
    await window.getByRole('tab').filter({ hasText: '工作台' }).click();
    const back = await window.evaluate(() => {
      const main = document.querySelector('main');
      if (!main) return null;
      const kids = Array.from(main.children);
      const term = kids.find(el => el.querySelector('[data-testid^="terminal-"]'));
      return {
        pageDisplays: kids
          .filter(el => !el.querySelector('[data-testid^="terminal-"]'))
          .map(el => getComputedStyle(el).display),
        termDisplay: term ? getComputedStyle(term).display : null,
        noStack: main.scrollHeight <= main.clientHeight + 1,
      };
    });
    expect(back?.pageDisplays).toContain('block'); // 工作台恢复显示
    expect(back?.termDisplay).toBe('none'); // 终端隐藏
    expect(back?.noStack).toBe(true);
  } finally {
    await app.close();
  }
});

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

    // 输入回环（term:data 流断言，不依赖 rows 渲染时机，也不依赖系统剪贴板——
    // 2026-12-21 机器级剪贴板卡死实证后去环境依赖）：命令行被 cmd 回显（第 1 次出现）
    // + 执行输出（第 2 次出现）都在 pty 输出流里；≥2 = 输入到达且真实执行（丢输入 = 0 次）
    await window.keyboard.type('echo shellbench-ok\r');
    await expect
      .poll(
        () =>
          window.evaluate(() => {
            const buf = (window as unknown as { __termBuf?: string }).__termBuf ?? '';
            return buf.split('shellbench-ok').length - 1;
          }),
        { timeout: 15000 },
      )
      .toBeGreaterThanOrEqual(2);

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

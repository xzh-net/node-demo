// e2e：浏览历史（D20）——记录钩子 + history:list 契约 + 新标签面板 + 右侧功能区
// （Task2/3/4 用例同文件；剪贴板断言一律打桩，机器剪贴板曾卡死——环境隔离铁律）

import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test, _electron as electron, type Page } from '@playwright/test';
import { waitForMainWindow } from './helpers.ts';

function invokeOn(page: Page, channel: string, ...args: unknown[]): Promise<Record<string, unknown>> {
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

test('history:list 契约：导航后可取到记录', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-hist-'));
  const server = createServer((_req, res) => res.end('<html>hist-ok</html>'));
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as AddressInfo).port;
  const expected = `http://localhost:${port}/`;

  try {
    const app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
    });
    const window = await waitForMainWindow(app);

    await invokeOn(window, 'browser:navigate', { url: `localhost:${port}` });
    // 注意：tabs:open/create 会同步先置 url，而历史记录发生在随后的 did-navigate——
    // 必须轮询 history:list 等导航真正落定（直接读会读到空）
    await expect
      .poll(
        async () => {
          const result = (await invokeOn(window, 'history:list')) as unknown as {
            entries: unknown[];
          };
          return result.entries.length;
        },
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);

    const result = (await invokeOn(window, 'history:list')) as unknown as {
      entries: Array<{ url: string; title: string; visitedAt: number }>;
    };
    expect(result.entries[0].url).toBe(expected);
    expect(typeof result.entries[0].visitedAt).toBe('number');
    expect(typeof result.entries[0].title).toBe('string');

    // limit 参数生效
    const limited = (await invokeOn(window, 'history:list', 1)) as unknown as {
      entries: unknown[];
    };
    expect(limited.entries).toHaveLength(1);

    await app.close();
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test('空白新标签显示历史：导航 → 重启 → 面板可见 → 点击导航', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-histpanel-'));
  const server = createServer((_req, res) => res.end('<html>panel-ok</html>'));
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as AddressInfo).port;
  const expected = `http://localhost:${port}/`;
  const launch = (): ReturnType<typeof electron.launch> =>
    electron.launch({
      args: ['.'],
      env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
    });

  try {
    // 轮次 A：导航产生历史（关窗同步冲刷）
    const appA = await launch();
    const windowA = await waitForMainWindow(appA);
    await invokeOn(windowA, 'browser:navigate', { url: `localhost:${port}` });
    await expect
      .poll(
        async () => {
          const r = (await invokeOn(windowA, 'history:list')) as unknown as { entries: unknown[] };
          return r.entries.length;
        },
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    await appA.close();

    // 轮次 B：开空白标签 → 「最近」面板可见（持久化生效）→ 点击条目导航
    const appB = await launch();
    const windowB = await waitForMainWindow(appB);
    await windowB.locator('nav[data-testid="rail"]').getByRole('button', { name: '网页' }).click();
    await expect(windowB.getByTestId('recent-panel')).toBeVisible();
    await expect(windowB.getByText(`localhost:${port}`)).toBeVisible(); // 条目 URL（title 空 → 主文本为去 scheme url）

    await windowB.getByTestId('recent-panel').getByText(`localhost:${port}`).click();
    await expect(windowB.getByLabel('地址栏')).toHaveValue(expected); // 点击 → 导航成功
    await appB.close();
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test('空白面板空态 + 快捷访问「打开历史」命令', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-histempty-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    // 无历史 → 空态
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '网页' }).click();
    await expect(window.getByTestId('recent-panel')).toBeVisible();
    await expect(window.getByText('暂无浏览记录')).toBeVisible();

    // 快捷访问「打开历史」= 再开一个空白标签（面板持续可见）
    const before = await window.getByRole('tab').count();
    await window.getByRole('button', { name: '快速访问' }).click();
    await window.getByText('打开历史').click();
    await expect.poll(() => window.getByRole('tab').count()).toBe(before + 1);
    await expect(window.getByTestId('recent-panel')).toBeVisible();

    await app.close();
  } finally {
    // 独立临时目录
  }
});

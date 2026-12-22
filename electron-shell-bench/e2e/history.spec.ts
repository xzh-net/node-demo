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

test('地址栏右侧功能区（原生弹出）：缩放契约 + 外开白名单 + 清除历史 + 不跳走回归', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-toolbar-'));
  const server = createServer((_req, res) => res.end('<html><title>工具页</title>tb</html>'));
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    const app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
    });
    const window = await waitForMainWindow(app);

    // 产生历史 + 当前标签有 url
    await invokeOn(window, 'browser:navigate', { url: `localhost:${port}` });
    await expect
      .poll(
        async () => {
          const r = (await invokeOn(window, 'history:list')) as unknown as { entries: unknown[] };
          return r.entries.length;
        },
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);

    // ① 渲染端无下拉 DOM（2026-12-21"页面跳走"回归源已移除：菜单全走原生 popup）
    expect(await window.getByRole('menu').count()).toBe(0);

    // 网页缩放契约（菜单动作的底层；菜单内容/分发由 navbar-menu 单测锁定——原生项无法自动化点击）
    let zoom = (await invokeOn(window, 'browser:zoom', 'in')) as unknown as { level: number };
    expect(zoom.level).toBe(1);
    zoom = (await invokeOn(window, 'browser:zoom', 'in')) as unknown as { level: number };
    expect(zoom.level).toBe(2);
    zoom = (await invokeOn(window, 'browser:zoom', 'out')) as unknown as { level: number };
    expect(zoom.level).toBe(1);
    zoom = (await invokeOn(window, 'browser:zoom', 'reset')) as unknown as { level: number };
    expect(zoom.level).toBe(0);
    zoom = (await invokeOn(window, 'browser:zoom', 'get')) as unknown as { level: number };
    expect(zoom.level).toBe(0);

    // 在浏览器中打开：非法地址被白名单拒绝（不真拉起系统浏览器——副作用隔离）
    await expect(
      invokeOn(window, 'browser:open-external', { url: 'javascript:alert(1)' }),
    ).rejects.toThrow(/地址无效/);

    // ② 空白标签：清除历史 → 列表空 + 面板经 history:changed 实时刷新
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '网页' }).click();
    await expect(window.getByTestId('recent-panel')).toBeVisible();
    await expect(window.getByText(`localhost:${port}`)).toBeVisible(); // 面板仍含历史
    await invokeOn(window, 'history:clear');
    await expect(window.getByText('暂无浏览记录')).toBeVisible(); // 面板实时刷新
    const cleared = (await invokeOn(window, 'history:list')) as unknown as { entries: unknown[] };
    expect(cleared.entries).toHaveLength(0);

    // ③ 跳走回归 + 原生弹出全链（证据链两级教训后定稿）：
    //    ①渲染端下拉遮挡 → 整页跳走；②渲染端 spy 被 contextBridge 冻结 → 假绿。
    //    现走主进程真值：包装 Menu.prototype.popup 计数（main 全局可写）证明弹出真实发起；
    //    选择链路用 keybd_event 注入 ↓↓Enter（菜单线程持焦点）端到端验证。
    await invokeOn(window, 'browser:navigate', { url: `localhost:${port}/first` });
    await expect
      .poll(() => window.getByLabel('地址栏').inputValue())
      .toBe(`http://localhost:${port}/first`);
    await invokeOn(window, 'browser:navigate', { url: `localhost:${port}/second` });
    await expect
      .poll(() => window.getByLabel('地址栏').inputValue())
      .toBe(`http://localhost:${port}/second`);

    // 处理器存在性（不开弹出的快验；通道未注册时错误文案不同 → 不会误绿）
    await expect(invokeOn(window, 'menu:popup-items', { items: [] })).rejects.toThrow(
      /菜单条目为空/,
    );

    // 主进程侧探针：包装 popup（绕开 contextBridge 冻结）——this 即弹出的菜单实例，
    // 供后续程序化选择（OS 注入按键抢前台受 Windows 前台锁限制且打断用户，弃用）
    await app.evaluate(({ Menu }) => {
      const g = globalThis as typeof globalThis & {
        __popupCount?: number;
        __lastMenu?: { items: Array<{ click(): void }> } | null;
      };
      g.__popupCount = 0;
      g.__lastMenu = null;
      const orig = Menu.prototype.popup;
      Menu.prototype.popup = function (this: unknown, ...args: unknown[]) {
        g.__popupCount = (g.__popupCount ?? 0) + 1;
        g.__lastMenu = this as { items: Array<{ click(): void }> };
        return (orig as (...a: unknown[]) => unknown).apply(this, args);
      } as typeof Menu.prototype.popup;
    });

    // 跳走根因的机制断言：包装视图实例 setVisible——原始 bug = useOccluder →
    // surface:set-occluded → hideAll → view.setVisible(false) 藏掉网页视图。
    // 原生弹出期间若零 false 调用，页面必然还在（主进程真值，不依赖截图/前台）。
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find(x =>
        x.webContents.getURL().includes('shellbench://'),
      );
      const g = globalThis as typeof globalThis & {
        __setVisible?: boolean[];
        __viewPatched?: boolean;
      };
      g.__setVisible = [];
      const view = w?.contentView.children.find(
        c => (c as { webContents?: unknown }).webContents !== undefined,
      ) as { setVisible(v: boolean): void } | undefined;
      g.__viewPatched = view !== undefined;
      if (view) {
        const orig = view.setVisible.bind(view);
        view.setVisible = (v: boolean) => {
          g.__setVisible?.push(v);
          orig(v);
        };
      }
    });

    await window.getByRole('button', { name: '更多操作' }).click();
    await expect
      .poll(async () => app.evaluate(() => (globalThis as { __popupCount?: number }).__popupCount ?? 0), {
        timeout: 10_000,
      })
      .toBeGreaterThan(0); // 弹出真实发起
    expect(await window.getByRole('menu').count()).toBe(0); // 渲染端无下拉 DOM（跳走的视觉源）
    // 根因机制断言：菜单打开期间视图零隐藏（setVisible(false) 从未发生 = 页面必然还在）
    const vis = await app.evaluate(
      () =>
        (globalThis as { __setVisible?: boolean[]; __viewPatched?: boolean }).__setVisible ?? [],
    );
    const patched = await app.evaluate(
      () => (globalThis as { __viewPatched?: boolean }).__viewPatched ?? false,
    );
    expect(patched).toBe(true); // 视图存在（防空探针假绿）
    expect(vis).not.toContain(false);

    // 选择链路：点首项（放大）的 click 回调 = 用户点击后 Electron 执行的同一处理器
    // → 渲染端 dispatchMore → browser:zoom level+1（历史导航链由「点击导航」用例覆盖）
    await app.evaluate(() => {
      const g = globalThis as {
        __lastMenu?: { items: Array<{ click(): void }> } | null;
      };
      g.__lastMenu?.items[0]?.click();
    });
    await expect
      .poll(
        async () =>
          ((await invokeOn(window, 'browser:zoom', 'get')) as unknown as { level: number }).level,
        { timeout: 10_000 },
      )
      .toBe(1);
    // 弹出期间地址不变（无导航发生）
    await expect(window.getByLabel('地址栏')).toHaveValue(`http://localhost:${port}/second`);
    await invokeOn(window, 'browser:zoom', 'reset'); // 还原

    await app.close();
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

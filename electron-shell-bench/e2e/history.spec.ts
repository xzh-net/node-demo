// e2e：浏览历史（D20）——记录钩子 + history:list 契约 + 新标签面板 + 右侧功能区
// （Task2/3/4 用例同文件；剪贴板断言一律打桩，机器剪贴板曾卡死——环境隔离铁律）

import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test, _electron as electron, type Page } from '@playwright/test';
import { waitForMainWindow } from './helpers.ts';

test('视图让位回程：空白标签导航后视图立即显示（地址回车/面板点击）+ 回退到空白即隐藏', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-reveal-'));
  // /slow 5 秒后才响应：揭示必须发生在提交前（乐观显示），否则慢站点长时间露工作台
  // （超时 3s < 响应 5s = 证明提交前揭示；余量给忙碌机器，2026-12-22 偶发教训）
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const slow = (req.url ?? '').includes('slow');
    const body = `<html><head><title>${slow ? '慢页' : '快页'}</title></head><body>${slow ? 'slow' : 'fast'}</body></html>`;
    if (slow) setTimeout(() => res.end(body), 5000);
    else res.end(body);
  });
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    const app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
    });
    const window = await waitForMainWindow(app);

    // 视图可见性探针：包装当前所有视图实例的 setVisible（主进程真值；重装即重置记录）
    const installSpy = (): Promise<boolean> =>
      app.evaluate(({ BrowserWindow }) => {
        const main = BrowserWindow.getAllWindows().find(w =>
          w.webContents.getURL().includes('shellbench://'),
        );
        if (!main) return false;
        const g = globalThis as typeof globalThis & { __vis?: boolean[] };
        g.__vis = [];
        for (const child of main.contentView.children) {
          const view = child as { webContents?: unknown; setVisible?: (v: boolean) => void };
          if (view.webContents === undefined || typeof view.setVisible !== 'function') continue;
          if ((view as { __wrapped?: boolean }).__wrapped) continue;
          (view as { __wrapped?: boolean }).__wrapped = true;
          const orig = view.setVisible.bind(view);
          view.setVisible = (v: boolean) => {
            g.__vis?.push(v);
            orig(v);
          };
        }
        return true;
      });
    const visCalls = (): Promise<boolean[]> =>
      app.evaluate(
        () => (globalThis as { __vis?: boolean[] }).__vis ?? [],
      );

    // 播种历史（快页）：开 web 标签并导航成功（创建分支自带 sync，此步不测揭示）
    await invokeOn(window, 'browser:navigate', { url: `localhost:${port}/fast` });
    await expect
      .poll(
        async () => {
          const r = (await invokeOn(window, 'history:list')) as unknown as { entries: unknown[] };
          return r.entries.length;
        },
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);

    // ① 地址栏回车（空白标签 → 慢页）：揭示必须在提交前发生（5s 慢页 vs 3s 超时）
    await invokeOn(window, 'tabs:open', {});
    expect(await installSpy()).toBe(true);
    await window.getByLabel('地址栏').fill(`localhost:${port}/slow`);
    await window.getByLabel('地址栏').press('Enter');
    await expect
      .poll(async () => (await visCalls()).includes(true), { timeout: 3_000 })
      .toBe(true); // 提交前视图已显示（无 syncHost 修复时此处必失败）

    // ② 面板点击（新空白标签 → 快页条目）
    await invokeOn(window, 'tabs:open', {});
    await expect(window.getByTestId('recent-panel')).toBeVisible();
    expect(await installSpy()).toBe(true);
    await window
      .getByTestId('recent-panel')
      .getByRole('button')
      .first()
      .click();
    await expect
      .poll(async () => (await visCalls()).includes(true), { timeout: 2_000 })
      .toBe(true);

    // ③ 回退到 about:blank → url 清空 → 视图必须隐藏（did-navigate 清 url 的 sync 回程）
    // 重置探针（封板审计修复①）：②的 show() 会把兄弟视图的 false 推进数组，不重置则
    // back 未发生轮询即已满足——把 sync() 删掉也照样绿（评审发现的假绿，零检出力）
    expect(await installSpy()).toBe(true);
    expect(
      ((await invokeOn(window, 'browser:back')) as unknown as { ok: boolean }).ok,
    ).toBe(true);
    await expect
      .poll(async () => (await visCalls()).includes(false), { timeout: 5_000 })
      .toBe(true);
    await expect(window.getByTestId('recent-panel')).toBeVisible(); // 渲染端也回到面板态

    await app.close();
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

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
  const server = createServer((_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8'); // 无 charset 时 Chromium 按本地默认编码猜标题 → 乱码
    res.end('<html><head><title>面板页</title></head><body>panel-ok</body></html>');
  });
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
          const r = (await invokeOn(windowA, 'history:list')) as unknown as {
            entries: Array<{ title?: string }>;
          };
          return r.entries.length;
        },
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    // 标题是导航后异步补写的（page-title-updated）——等到落定再关窗，否则格式断言拿不到标题
    await expect
      .poll(
        async () => {
          const r = (await invokeOn(windowA, 'history:list')) as unknown as {
            entries: Array<{ title?: string }>;
          };
          return r.entries[0]?.title ?? '';
        },
        { timeout: 15_000 },
      )
      .toBe('面板页');
    await appA.close();

    // 轮次 B：开空白标签 → 「最近」面板可见（持久化生效）→ 点击条目导航
    const appB = await launch();
    const windowB = await waitForMainWindow(appB);
    await windowB.locator('nav[data-testid="rail"]').getByRole('button', { name: '网页' }).click();
    await expect(windowB.getByTestId('recent-panel')).toBeVisible();
    // 条目单行样式（2026-12-22 截图裁定）：`标题 - 去scheme URL`（title 空则仅 URL）
    const entry = windowB.getByTestId('recent-panel').getByText(`localhost:${port}`);
    await expect(entry).toBeVisible();
    await expect(entry).toContainText(' - ');

    // 列表块水平居中（2026-12-22 追加裁定）：面板中心 ≈ 内容区（左竖栏以右）中心
    const geo = await windowB.evaluate(() => {
      const p = document.querySelector('[data-testid="recent-panel"]');
      const r = p?.getBoundingClientRect();
      const rail = 60; // 左竖栏宽（RAIL_WIDTH）
      return {
        panelCenter: r ? r.left + r.width / 2 : -1,
        contentCenter: (rail + window.innerWidth) / 2,
      };
    });
    expect(Math.abs(geo.panelCenter - geo.contentCenter)).toBeLessThan(24);

    await entry.click();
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

    // ③ 跳走回归 + D23 自绘弹窗全链（原生菜单平台盲区已消除：弹窗=普通窗口，e2e 可真实点击）
    //    教训链：渲染端下拉遮挡跳走 → 原生弹出（系统灰不可调、"没有置灰"）→ D23 自绘弹窗。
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

    // 跳走根因机制探针：包装【所有】视图的 setVisible——原始 bug = useOccluder →
    // surface:set-occluded → hideAll 藏掉全部网页视图。
    // 断言语义（2026-12-22 修正）：hideAll 发生时【每个】视图都会收到 false；
    // 而 show() 对后台兄弟视图的单个 false 是合法行为（web-1 后台隐藏）——
    // 旧断言"零 false"会把合法兄弟隐藏误判为回归（多视图时序偶发，两轮实测）。
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find(x =>
        x.webContents.getURL().includes('shellbench://'),
      );
      const g = globalThis as typeof globalThis & {
        __visByView?: boolean[][];
        __viewPatched?: boolean;
      };
      g.__visByView = [];
      g.__viewPatched = false;
      for (const child of w?.contentView.children ?? []) {
        const view = child as { webContents?: unknown; setVisible?: (v: boolean) => void };
        if (view.webContents === undefined || typeof view.setVisible !== 'function') continue;
        const log: boolean[] = [];
        g.__visByView.push(log);
        g.__viewPatched = true;
        const orig = view.setVisible.bind(view);
        view.setVisible = (v: boolean) => {
          log.push(v);
          orig(v);
        };
      }
    });

    await window.getByRole('button', { name: '更多操作' }).click();
    const popup = await findPopupWindow(app); // D23：弹窗真实出现（可交互窗口）
    expect(await window.getByRole('menu').count()).toBe(0); // 渲染端无下拉 DOM（跳走的视觉源）

    // 弹窗打开期间：hideAll 未发生（不存在"所有视图同时被藏"）= 页面必然还在
    const visByView = await app.evaluate(
      () => (globalThis as { __visByView?: boolean[][] }).__visByView ?? [],
    );
    const patched = await app.evaluate(
      () => (globalThis as { __viewPatched?: boolean }).__viewPatched ?? false,
    );
    expect(patched).toBe(true); // 至少一个视图（防空探针假绿）
    const allHidden = visByView.length > 0 && visByView.every(log => log.includes(false));
    expect(allHidden, `visByView=${JSON.stringify(visByView)}`).toBe(false); // 全藏 = hideAll = 跳走根因

    // 弹窗内容 = 六项（有地址；重置缩放 level0 应禁用）
    const rows = await popup.locator('.row').allTextContents();
    expect(rows).toEqual(['放大', '缩小', '重置缩放', '复制链接', '在浏览器中打开', '清除历史记录']);
    // 置灰样式根治点（2026-12-22 用户裁定）：禁用=浅灰 #b6bdc9、可点=近黑 #1f2937
    expect(await rowColor(popup, /^重置缩放$/)).toBe('rgb(182, 189, 201)');
    expect(await rowColor(popup, /^清除历史记录$/)).toBe('rgb(31, 41, 55)');

    // 真实点击「放大」→ 弹窗结算关窗 + 渲染端动作（zoom+1）——原生菜单时代不可测的链路
    await popup
      .locator('.row', { hasText: /^放大$/ })
      .click()
      .catch(ignoreClosed);
    await expect
      .poll(
        async () =>
          ((await invokeOn(window, 'browser:zoom', 'get')) as unknown as { level: number }).level,
        { timeout: 10_000 },
      )
      .toBe(1);
    await expect
      .poll(() => app.windows().some(w => w.url().includes('menu-popup.html')), { timeout: 10_000 })
      .toBe(false); // 选中即关窗
    await expect(window.getByLabel('地址栏')).toHaveValue(`http://localhost:${port}/second`); // 无导航
    await invokeOn(window, 'browser:zoom', 'reset'); // 还原

    // Esc 取消链路：再开 → Esc → 关窗、无动作（level 保持 0）
    await window.getByRole('button', { name: '更多操作' }).click();
    const popup2 = await findPopupWindow(app);
    await expect(popup2.locator('.row')).toHaveCount(6); // 就绪后再 Esc（防半死窗口假绿）
    await popup2.keyboard.press('Escape').catch(ignoreClosed);
    await expect
      .poll(() => app.windows().some(w => w.url().includes('menu-popup.html')), { timeout: 10_000 })
      .toBe(false);
    expect(
      ((await invokeOn(window, 'browser:zoom', 'get')) as unknown as { level: number }).level,
    ).toBe(0);

    // ④ 空白标签（无地址）→ 除「清除历史记录」外全部禁用（样式 + 真实点击清除全链）
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '网页' }).click();
    await expect(window.getByTestId('recent-panel')).toBeVisible();
    await expect(window.getByText(`localhost:${port}`).first()).toBeVisible(); // 有历史（/first /second）
    await window.getByRole('button', { name: '更多操作' }).click();
    const popup3 = await findPopupWindow(app);
    for (const label of [
      /^放大$/,
      /^缩小$/,
      /^重置缩放$/,
      /^复制链接$/,
      /^在浏览器中打开$/,
    ]) {
      expect(await rowColor(popup3, label)).toBe('rgb(182, 189, 201)'); // 五项全部浅灰
    }
    expect(await rowColor(popup3, /^清除历史记录$/)).toBe('rgb(31, 41, 55)'); // 唯一可点
    await popup3
      .locator('.row', { hasText: /^清除历史记录$/ })
      .click()
      .catch(ignoreClosed);
    await expect
      .poll(
        async () => {
          const r = (await invokeOn(window, 'history:list')) as unknown as { entries: unknown[] };
          return r.entries.length;
        },
        { timeout: 10_000 },
      )
      .toBe(0);
    await expect(window.getByText('暂无浏览记录')).toBeVisible(); // 面板实时空态

    await app.close();
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

/** D23 弹窗窗口定位（自绘弹窗=普通 BrowserWindow，可被 Playwright 枚举/交互——原生菜单盲区已消）。 */
async function findPopupWindow(
  app: Awaited<ReturnType<typeof electron.launch>>,
): Promise<Page> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const found = app.windows().find(w => w.url().includes('menu-popup.html'));
    if (found) return found;
    if (Date.now() > deadline) throw new Error('菜单弹窗未出现');
    await new Promise(resolve => setTimeout(resolve, 150));
  }
}

/** 弹窗行的计算颜色（置灰样式断言：禁用 #b6bdc9 浅灰 vs 可点 #1f2937 近黑）。 */
function rowColor(popup: Page, label: RegExp): Promise<string> {
  return popup.locator('.row', { hasText: label }).evaluate(el => getComputedStyle(el).color);
}

/** 弹窗交互的"关窗竞态"容忍：点击/Esc 送达即触发结算销毁，Playwright 应答可能赶上关窗
 *  报 closed——事件已送达（后续结局断言兜底真实故障），非 closed 错误照常抛。 */
function ignoreClosed(error: unknown): void {
  if (!String(error).includes('closed')) throw error;
}

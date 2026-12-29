// e2e：设置接线批次（D18）——重置设置两步确认回默认、且不影响标签。
// 通道语义（D18，原 spec §5.5 已并入设计文档）：settings:reset 只重置设置文件，标签与窗口状态不动。

import { mkdtemp, writeFile } from 'node:fs/promises';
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

test('重置设置：两步确认回默认，且不影响标签', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-reset-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);

    // 先改两项设置（主题 + 新标签页地址）
    await invokeOn(window, 'settings:update', {
      appearance: { theme: 'dark' },
      browser: { homepage: 'https://ok.example/' },
    });
    const before = (await invokeOn(window, 'settings:get')) as unknown as {
      settings: { appearance: { theme: string }; browser: { homepage: string } };
    };
    expect(before.settings.appearance.theme).toBe('dark');
    expect(before.settings.browser.homepage).toBe('https://ok.example/');

    // 设置页 → 数据与存储分类
    await window.getByTestId('tab-bar').getByText('设置', { exact: true }).click();
    await window.locator('aside').getByRole('button', { name: '数据与存储' }).click();

    // 两步确认：首次点击进入确认态（文案变化），再次点击执行
    await window.getByRole('button', { name: '重置为默认' }).click();
    await expect(window.getByRole('button', { name: '再次点击确认' })).toBeVisible();
    await window.getByRole('button', { name: '再次点击确认' }).click();

    // 回默认（经 settings:changed 广播/返回载荷）
    await expect
      .poll(async () => {
        const s = (await invokeOn(window, 'settings:get')) as unknown as {
          settings: { appearance: { theme: string }; browser: { homepage: string } };
        };
        return `${s.settings.appearance.theme}|${s.settings.browser.homepage}`;
      })
      .toBe('system|');

    // 影响半径：标签数量不变（重置只动设置文件）
    const tabs = (await invokeOn(window, 'tabs:get')) as unknown as { tabs: unknown[] };
    expect(tabs.tabs).toHaveLength(2);
  } finally {
    await app.close();
  }
});

test('数据文件夹：app:open-user-data 打开 userData 目录返回 ok', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-datafolder-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    const result = (await invokeOn(window, 'app:open-user-data')) as unknown as {
      ok: boolean;
      error?: string;
    };
    expect(result.ok, result.error).toBe(true); // 测试机会短暂弹出资源管理器（原 spec §7 已并入设计文档，可接受）
  } finally {
    await app.close();
  }
});

test('调色板与强调色：settings → CSS 变量与 data 属性，色板按钮真实可点', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-palette-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    const readVars = (): Promise<{ palette: string; accent: string; mist: string; signal: string }> =>
      window.evaluate(() => ({
        palette: document.documentElement.dataset.palette ?? '',
        accent: document.documentElement.dataset.accent ?? '',
        mist: getComputedStyle(document.documentElement).getPropertyValue('--mist').trim(),
        signal: getComputedStyle(document.documentElement).getPropertyValue('--signal').trim(),
      }));

    // 首绘断言用轮询：waitForMainWindow 可能先于渲染层挂载（useLayoutEffect 写默认套）
    await expect.poll(async () => (await readVars()).palette).toBe('graphite');
    const base = await readVars();
    expect(base.mist).toBe('#F4F6F9'); // 默认值 = 历史 token（渲染端实际应用）

    // settings 驱动：中性灰表面 + 靛蓝强调 → 变量与 data 属性跟随
    await invokeOn(window, 'settings:update', { appearance: { palette: 'neutral' } });
    await expect.poll(async () => (await readVars()).palette).toBe('neutral');
    expect((await readVars()).mist).not.toBe(base.mist);

    await invokeOn(window, 'settings:update', { appearance: { accent: 'indigo' } });
    await expect.poll(async () => (await readVars()).accent).toBe('indigo');
    expect((await readVars()).signal).not.toBe(base.signal);

    // 终审 Critical#1：暗色下 Tailwind alpha 修饰必须保留（裸 var 会退化成 100% 纯色）
    await invokeOn(window, 'settings:update', { appearance: { theme: 'dark' } });
    await expect
      .poll(() => window.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(true);
    const railBg = (): Promise<string> =>
      window.evaluate(() => {
        const el = document.querySelector('nav[data-testid="rail"] button');
        return el ? getComputedStyle(el).backgroundColor : '';
      });
    // 按钮带 transition-colors：轮询等过渡落定（瞬间读会拿到过渡起点的浅色值）
    // 此刻 accent=indigo → 15% 应为靛蓝（同时证明 accent 流入 alpha 链）
    await expect.poll(railBg).toBe('rgba(129, 140, 248, 0.15)');
    // 终审 Review Focus#1：暗色色板值到位（sand 机身 900）
    await invokeOn(window, 'settings:update', { appearance: { palette: 'sand' } });
    await expect
      .poll(() =>
        window.evaluate(() =>
          getComputedStyle(document.documentElement).getPropertyValue('--graphite-900').trim(),
        ),
      )
      .toBe('#262119');

    // 色板按钮真实可点（设置页 → 外观分类默认可见）
    await window.getByTestId('tab-bar').getByText('设置', { exact: true }).click();
    await window.getByRole('button', { name: '调色板 sand' }).click();
    await expect.poll(async () => (await readVars()).palette).toBe('sand');

    // D19 新色板接线：点 vscode → --mist 变官方亮底；芯片双色拼接 style 真实存在
    await window.getByRole('button', { name: '调色板 vscode' }).click();
    await expect.poll(async () => (await readVars()).mist).toBe('#F3F3F3');
    const chipStyle = await window.evaluate(
      () => document.querySelector('[aria-label="调色板 vscode"]')?.getAttribute('style') ?? '',
    );
    // style 属性经浏览器序列化为 rgb() 形式（拼接两半 = #F3F3F3 / #1E1E1E）
    expect(chipStyle).toContain('rgb(243, 243, 243)'); // 拼接浅半（mist）
    expect(chipStyle).toContain('rgb(30, 30, 30)'); // 拼接深半（graphite900）

    // maru 样式参考（D19b）：135° 斜向拼接 + 悬停缩放 + 强调色选中白勾 + title 提示
    const graphiteStyle = await window.evaluate(
      () => document.querySelector('[aria-label="调色板 graphite"]')?.getAttribute('style') ?? '',
    );
    expect(graphiteStyle).toContain('135deg'); // 斜向拼接（maru PaletteSwatches）
    const paletteClass = await window.evaluate(
      () => document.querySelector('[aria-label="调色板 graphite"]')?.className ?? '',
    );
    expect(paletteClass).toContain('hover:scale-105');
    const paletteTitle = await window.evaluate(
      () => document.querySelector('[aria-label="调色板 vscode"]')?.getAttribute('title') ?? '',
    );
    expect(paletteTitle).toBe('VS Code'); // title = 人话名（maru 同款）
    const accentClass = await window.evaluate(
      () => document.querySelector('[aria-label="强调色 indigo"]')?.className ?? '',
    );
    expect(accentClass).toContain('hover:scale-110');
    const accentHasCheck = await window.evaluate(
      () => !!document.querySelector('[aria-label="强调色 indigo"] svg'),
    );
    expect(accentHasCheck).toBe(true); // 当前选中态（accent=indigo）白色对勾（maru AccentSwatches）

    // 复原默认（含主题）
    await invokeOn(window, 'settings:update', {
      appearance: { palette: 'graphite', accent: 'signal', theme: 'system' },
    });
    await expect.poll(async () => (await readVars()).mist).toBe('#F4F6F9');
    await expect.poll(async () => (await readVars()).signal).toBe('#0D9488');
  } finally {
    await app.close();
  }
});

test('终端字体/字号：settings → xterm options 热更新（keep-alive 不重建）', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-termfont-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '终端' }).click();
    await expect(window.locator('.xterm')).toBeVisible();

    await invokeOn(window, 'settings:update', { terminal: { fontFamily: 'Consolas', fontSize: 18 } });
    await expect.poll(async () => (await readFont(window))?.family ?? '').toContain('Consolas');
    await expect.poll(async () => (await readFont(window))?.size ?? '').toBe('18px');

    // 复位 → 回退内置栈与默认字号
    await invokeOn(window, 'settings:update', { terminal: { fontFamily: '', fontSize: 13 } });
    await expect.poll(async () => (await readFont(window))?.family ?? '').toContain('Cascadia Code');
    await expect.poll(async () => (await readFont(window))?.size ?? '').toBe('13px');
  } finally {
    await app.close();
  }
});

test('终端字体/字号：设置先于打开 → 新开终端即应用（创建期读设置，2026-12-22 用户反馈）', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-termfont-new'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    // 先写设置（此时无终端实例，热更新 effect 无处可施）→ 再开终端
    await invokeOn(window, 'settings:update', { terminal: { fontFamily: 'Consolas', fontSize: 18 } });
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '终端' }).click();
    await expect(window.locator('.xterm')).toBeVisible();

    // 新开实例必须直接吃到设置（回归：构造期硬编码 13 → 热更新 effect 因 termRef 为空早退、
    // 且 terminal 引用不再变化 → 永远停在默认值）
    await expect.poll(async () => (await readFont(window))?.size ?? '').toBe('18px');
    await expect.poll(async () => (await readFont(window))?.family ?? '').toContain('Consolas');
  } finally {
    await app.close();
  }
});

/** xterm 内联字体样式的元素（measure/rows 容器随 options 更新）——两个字体用例共用。 */
function readFont(window: import('@playwright/test').Page): Promise<{ family: string; size: string } | null> {
  return window.evaluate(() => {
    const root = document.querySelector('.xterm');
    if (!root) return null;
    const hit = [root, ...root.querySelectorAll('*')].find(
      el => (el as HTMLElement).style.fontFamily,
    ) as HTMLElement | undefined;
    return hit ? { family: hit.style.fontFamily, size: hit.style.fontSize } : null;
  });
}

test('恢复上次标签：开启 → web 标签 → 重启恢复且地址栏可见 URL；关闭后不再恢复', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-restore-'));
  const navServer = createServer((_req, res) => res.end('<html>restore-ok</html>'));
  await new Promise<void>(resolve => navServer.listen(0, resolve));
  const port = (navServer.address() as AddressInfo).port;
  const expectedUrl = `http://localhost:${port}/`;

  const launch = async (): ReturnType<typeof electron.launch> =>
    electron.launch({
      args: ['.'],
      env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
    });

  try {
    // ── 轮次 A：开启恢复 + 开 web 标签（激活态 = 该标签）→ 关闭（触发落盘冲刷）──
    const appA = await launch();
    const windowA = await waitForMainWindow(appA);
    await invokeOn(windowA, 'settings:update', { browser: { restoreTabs: true } });
    await invokeOn(windowA, 'browser:navigate', { url: `localhost:${port}` });
    await expect
      .poll(async () => {
        const s = (await invokeOn(windowA, 'tabs:get')) as unknown as {
          tabs: Array<{ kind: string; url?: string }>;
        };
        return s.tabs.find(t => t.kind === 'web')?.url ?? '';
      })
      .toContain(`localhost:${port}`);
    await appA.close();

    // ── 轮次 B：重启 → web 标签恢复 + 激活恢复（Q5/Q8：地址栏可见 URL = 视图激活代理）──
    const appB = await launch();
    const windowB = await waitForMainWindow(appB);
    const snapB = (await invokeOn(windowB, 'tabs:get')) as unknown as {
      tabs: Array<{ kind: string; url?: string }>;
      activeId: string | null;
    };
    const restored = snapB.tabs.filter(t => t.kind === 'web');
    expect(restored).toHaveLength(1);
    expect(restored[0].url).toBe(expectedUrl);
    await expect(windowB.getByLabel('地址栏')).toHaveValue(expectedUrl); // Q5：激活 = 恢复的 web
    await appB.close();

    // ── 轮次 C/D：关闭开关（Q6c 清除）→ 重启不再恢复 ──
    const appC = await launch();
    const windowC = await waitForMainWindow(appC);
    await invokeOn(windowC, 'settings:update', { browser: { restoreTabs: false } });
    await appC.close();

    const appD = await launch();
    const windowD = await waitForMainWindow(appD);
    const snapD = (await invokeOn(windowD, 'tabs:get')) as unknown as {
      tabs: Array<{ kind: string }>;
    };
    expect(snapD.tabs.filter(t => t.kind === 'web')).toHaveLength(0);
    await appD.close();
  } finally {
    await new Promise<void>(resolve => navServer.close(() => resolve()));
  }
});

test('窗口底色随主题/调色板刷新（终审 Important#5）', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-winbg-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    // 按 URL 锁定主窗口：getAllWindows()[0] 可能命中未销毁的 splash（底色同为 mist，间歇误读）
    const readBg = (): Promise<string> =>
      app.evaluate(({ BrowserWindow }) => {
        const main = BrowserWindow.getAllWindows().find(w =>
          w.webContents.getURL().includes('shellbench://'),
        );
        return main ? main.getBackgroundColor() : '';
      });

    expect(await readBg()).toBe('#F4F6F9'); // 默认亮色 mist

    await invokeOn(window, 'settings:update', { appearance: { theme: 'dark' } });
    await expect.poll(readBg).toBe('#141D27'); // graphite-900

    await invokeOn(window, 'settings:update', { appearance: { palette: 'sand' } });
    await expect.poll(readBg).toBe('#262119'); // sand 暗色机身（palette 流入）

    // 复原
    await invokeOn(window, 'settings:update', {
      appearance: { theme: 'system', palette: 'graphite' },
    });
    await expect.poll(readBg).toBe('#F4F6F9');
  } finally {
    await app.close();
  }
});

test('恢复守卫：maxTabs 截断不回写会话 + activeUrl 被截断时回退激活（终审 Important#1）', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-restore-guard-'));
  const urlA = 'http://localhost:1/a';
  const urlB = 'http://localhost:2/b';
  // 预置 settings（已开启恢复 + 上限1，启动即进入截断场景；Q6b 的开启即存不介入）
  await writeFile(
    join(userData, 'shellbench-settings.json'),
    `${JSON.stringify({ version: 2, browser: { restoreTabs: true, maxTabs: 1 } }, null, 2)}\n`,
    'utf8',
  );
  // 预置会话：2 个 URL，activeUrl 指向会被截断的第 2 个
  await writeFile(
    join(userData, 'shellbench-session.json'),
    `${JSON.stringify({ urls: [urlA, urlB], activeUrl: urlB }, null, 2)}\n`,
    'utf8',
  );

  try {
    const app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
    });
    const window = await waitForMainWindow(app);

    // 恢复只建出 1 个（maxTabs 截断）；activeUrl 指向被截断项 → 回退激活首个恢复 web
    const snap = (await invokeOn(window, 'tabs:get')) as unknown as {
      tabs: Array<{ kind: string; url?: string }>;
    };
    const webTabs = snap.tabs.filter(t => t.kind === 'web');
    expect(webTabs).toHaveLength(1);
    expect(webTabs[0].url).toBe(urlA);
    await expect(window.getByLabel('地址栏')).toHaveValue(urlA); // Q5 回退激活

    // 等过 500ms 防抖：无守卫时这里会把截断后的 [a] 回写覆盖会话（终审 Important#1）
    await new Promise(r => setTimeout(r, 900));
    await app.close();

    const { readFile } = await import('node:fs/promises');
    const raw = JSON.parse(
      await readFile(join(userData, 'shellbench-session.json'), 'utf8'),
    ) as { urls: string[] };
    expect(raw.urls).toEqual([urlA, urlB]); // 恢复是只读操作：截断不得回写
  } finally {
    // 独立临时目录，无须清理
  }
});

test('界面字体：settings.uiFont → --ui-font 变量与 body 字体回退', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-uifont-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);

    // 设置字体 → 内联 --ui-font 覆盖 :root 默认栈，body 计算字体跟随
    await invokeOn(window, 'settings:update', { appearance: { uiFont: 'Consolas' } });
    await expect
      .poll(() =>
        window.evaluate(() => document.documentElement.style.getPropertyValue('--ui-font')),
      )
      .toContain('Consolas');
    const withFont = await window.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(withFont).toContain('Consolas');

    // 清空 → 移除内联值，回退 :root 默认系统栈
    await invokeOn(window, 'settings:update', { appearance: { uiFont: '' } });
    await expect
      .poll(() =>
        window.evaluate(() => document.documentElement.style.getPropertyValue('--ui-font')),
      )
      .toBe('');
    const fallback = await window.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(fallback).not.toContain('Consolas');
    expect(fallback).toContain('Segoe UI'); // 默认栈仍在
  } finally {
    await app.close();
  }
});

// e2e 验收（2026-12-22 用户裁定标准）：设置页逐项过——**真人点击控件 + 验真实效果**，
// 不走 invoke('settings:update') 捷径；占位项（语言、编辑器×4：本地状态不发 IPC）显式跳过。
// 效果标准示例：字号→查 xterm 实际 px、重置→查磁盘 settings 文件回默认、上限→查真弹拒绝。
// 读取状态（tabs:get / app:info / fs）只用作断言真值，操作一律点击。

import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';
import { waitForMainWindow } from './helpers.ts';

type App = Awaited<ReturnType<typeof electron.launch>>;

/** 读磁盘上的设置文件（重置/持久化的文件级真值）——测试进程直读（userData=本用例 mkdtemp 路径）。 */
async function readSettingsFile(
  userData: string,
): Promise<{
  update?: { autoCheck?: boolean };
  appearance?: { accent?: string; zoom?: number };
  terminal?: { fontSize?: number };
  browser?: { maxTabs?: number };
}> {
  const text = await readFile(join(userData, 'shellbench-settings.json'), 'utf8');
  return JSON.parse(text);
}

/** xterm 内联字体（效果读数：构造期/热更新后的真实 options 落到 DOM）。 */
function readFont(window: import('@playwright/test').Page): Promise<{ family: string; size: string } | null> {
  return window.evaluate(() => {
    const root = document.querySelector('.xterm');
    if (!root) return null;
    const hit = [root, ...root.querySelectorAll('*')].find(el => (el as HTMLElement).style.fontFamily) as
      | HTMLElement
      | undefined;
    return hit ? { family: hit.style.fontFamily, size: hit.style.fontSize } : null;
  });
}

function railButton(window: import('@playwright/test').Page, name: string) {
  return window.locator('nav[data-testid="rail"]').getByRole('button', { name });
}

test('设置验收·外观：主题/调色板/强调色/缩放/界面字体（真人点击→效果）', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-acc-app-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    await railButton(window, '设置').click();
    const nav = window.getByRole('navigation', { name: '设置分类' });
    await nav.getByRole('button', { name: '外观' }).click();
    await expect(window.getByRole('heading', { name: '外观', level: 2 })).toBeVisible();

    // 主题：点「深色」→ html.dark 真出现；点「浅色」→ 消失
    await window.getByRole('button', { name: '深色', exact: true }).click();
    await expect
      .poll(() => window.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(true);
    await window.getByRole('button', { name: '浅色', exact: true }).click();
    await expect
      .poll(() => window.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(false);

    // 调色板：点 VS Code → 选中态 + 表面色变量真变（--mist = #F3F3F3）
    await window.getByRole('button', { name: '调色板 vscode' }).click();
    await expect(window.getByRole('button', { name: '调色板 vscode' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect
      .poll(() =>
        window.evaluate(() =>
          getComputedStyle(document.body).getPropertyValue('--mist').trim().toLowerCase(),
        ),
      )
      .toBe('#f3f3f3');

    // 强调色：点 Ant 蓝 → 选中态 + 强调变量真变
    const accentBefore = await window.evaluate(() =>
      getComputedStyle(document.body).getPropertyValue('--signal-500').trim(),
    );
    await window.getByRole('button', { name: '强调色 ant' }).click();
    await expect(window.getByRole('button', { name: '强调色 ant' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect
      .poll(() =>
        window.evaluate(() =>
          getComputedStyle(document.body).getPropertyValue('--signal-500').trim(),
        ),
      )
      .not.toBe(accentBefore);

    // 界面缩放：点「增加」→ 页面 clientWidth 真缩小（setZoomFactor 生效）；点回恢复
    const widthBefore = await window.evaluate(() => document.documentElement.clientWidth);
    await window.getByRole('button', { name: '增加界面缩放' }).click();
    await expect
      .poll(() => window.evaluate(() => document.documentElement.clientWidth))
      .toBeLessThan(widthBefore);
    await window.getByRole('button', { name: '减少界面缩放' }).click();
    await expect
      .poll(() => window.evaluate(() => document.documentElement.clientWidth))
      .toBe(widthBefore);

    // 界面字体：下拉选「Microsoft YaHei UI」→ --ui-font 真写入；回系统默认 → 清空
    await window.getByLabel('界面字体').selectOption({ label: 'Microsoft YaHei UI' });
    await expect
      .poll(() =>
        window.evaluate(() =>
          getComputedStyle(document.body).getPropertyValue('--ui-font').trim(),
        ),
      )
      .toContain('Microsoft YaHei UI');
    await window.getByLabel('界面字体').selectOption({ label: '系统默认' });
    // 空值 = 移除内联 --ui-font（回退 :root 默认栈）——App.tsx else 分支的真实行为
    await expect
      .poll(() => window.evaluate(() => document.documentElement.style.getPropertyValue('--ui-font')))
      .toBe('');

    // 占位跳过（不验收）：语言（本地状态，hint 标占位）
  } finally {
    await app.close();
  }
});

test('设置验收·应用：更新检查/新标签页地址/上限/快捷键/关闭行为（真人点击→效果）', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-acc-app2-'));
  const dialogs: string[] = [];
  const launch = (): Promise<App> =>
    electron.launch({
      args: ['.'],
      env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
    });
  let app = await launch();

  try {
    const window0 = await waitForMainWindow(app);
    let window = window0;
    window.on('dialog', dialog => {
      dialogs.push(dialog.message());
      void dialog.accept();
    });
    const nav = () => window.getByRole('navigation', { name: '设置分类' });
    await railButton(window, '设置').click();
    await nav().getByRole('button', { name: '应用' }).click();

    // 自动检查更新：点开关翻转 → 重启后仍是新值（持久化效果）
    const autoCheck = window.getByRole('switch', { name: '启动时自动检查更新' });
    const before = (await autoCheck.getAttribute('aria-checked')) === 'true';
    await autoCheck.click();
    await expect(autoCheck).toHaveAttribute('aria-checked', String(!before));
    await app.close();

    app = await launch();
    window = await waitForMainWindow(app);
    window.on('dialog', dialog => {
      dialogs.push(dialog.message());
      void dialog.accept();
    });
    await railButton(window, '设置').click();
    await nav().getByRole('button', { name: '应用' }).click();
    await expect(window.getByRole('switch', { name: '启动时自动检查更新' })).toHaveAttribute(
      'aria-checked',
      String(!before),
    );
    // 持久化的文件级真值
    const file = await readSettingsFile(userData);
    expect(file.update?.autoCheck).toBe(!before);

    // 新标签页地址：填 https://example.com/ → 点「网页」新开标签真导航过去；清空 → 空白
    const homepage = window
      .locator('div.justify-between')
      .filter({ hasText: '新标签页地址' })
      .locator('input');
    await homepage.fill('https://example.com/');
    await homepage.press('Enter');
    await railButton(window, '网页').click();
    await expect.poll(() => window.getByLabel('地址栏').inputValue()).toBe('https://example.com/');
    await railButton(window, '设置').click(); // 回设置页继续验收
    await nav().getByRole('button', { name: '应用' }).click();
    await homepage.fill('');
    await homepage.press('Enter');
    await railButton(window, '网页').click();
    await expect.poll(() => window.getByLabel('地址栏').inputValue()).toBe('');
    await railButton(window, '设置').click();
    await nav().getByRole('button', { name: '应用' }).click();

    // 标签数量上限：当前 web=2 → 填 2 → 再开 → 真弹「标签数量已达上限」
    const maxTabs = window
      .locator('div.justify-between')
      .filter({ hasText: '标签数量上限' })
      .locator('input');
    await maxTabs.fill('2');
    await maxTabs.press('Enter');
    await railButton(window, '网页').click();
    await expect.poll(() => dialogs.length).toBeGreaterThan(0);
    expect(dialogs[dialogs.length - 1]).toContain('标签数量已达上限');
    await maxTabs.fill('12'); // 还原，给快捷键测试让路
    await maxTabs.press('Enter');

    // 新建标签页快捷键：点录制 → 按 Ctrl+Alt+N 提交 → 再按该组合 → 真开新标签
    const tabsBefore = await window.getByTestId('tab-bar').getByRole('tab').count();
    const shortcut = window
      .locator('div.justify-between')
      .filter({ hasText: '新建标签页' })
      .getByRole('button');
    await shortcut.click();
    await expect(shortcut).toContainText('按下组合键');
    await window.keyboard.press('Control+Alt+N');
    await expect(shortcut).toHaveText('Ctrl+Alt+N'); // 录制提交的真值
    await window.keyboard.press('Control+Alt+N');
    await expect
      .poll(() => window.getByTestId('tab-bar').getByRole('tab').count())
      .toBe(tabsBefore + 1);

    // 回设置页（快捷键刚开了新标签、激活已切走）
    await railButton(window, '设置').click();
    await nav().getByRole('button', { name: '应用' }).click();

    // 关闭行为：点「隐藏到托盘」→ 关窗 → 窗口隐藏但不销毁（tray 常驻效果）
    await window.getByRole('button', { name: '隐藏到托盘', exact: true }).click();
    await window.evaluate(() =>
      (
        window as unknown as { shellbench: { invoke(c: string): Promise<unknown> } }
      ).shellbench.invoke('window:close'),
    );
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) => {
          const all = BrowserWindow.getAllWindows();
          return all.length > 0 && !all.some(w => w.isVisible());
        }),
      )
      .toBe(true); // 仍在（未退出）且已隐藏 = 托盘常驻
    // '退出' 分支 = 默认行为，由本套件每次 app.close 正常退出兜底验证
  } finally {
    await app.close().catch(() => undefined);
  }
});

test('设置验收·终端：字号/字体/默认 shell/非法 shell（真人点击→效果）', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-acc-term-'));
  const dialogs: string[] = [];
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    window.on('dialog', dialog => {
      dialogs.push(dialog.message());
      void dialog.accept();
    });
    await railButton(window, '设置').click();
    await window.getByRole('navigation', { name: '设置分类' })
      .getByRole('button', { name: '终端' })
      .click();

    // 字号（用户样例）：设置页点「增加字号」×2 → 13→15 → 开终端 → xterm 真是 15px
    await window.getByRole('button', { name: '增加字号' }).click();
    await window.getByRole('button', { name: '增加字号' }).click();
    await railButton(window, '终端').click();
    await expect(window.locator('.xterm')).toBeVisible();
    await expect.poll(async () => (await readFont(window))?.size ?? '').toBe('15px');

    // 字体：设置页填 Consolas 回车 → 已开终端热更新为 Consolas；清空回退内置栈
    await window.getByRole('tab', { name: '设置' }).click();
    const termFont = window
      .locator('div.justify-between')
      .filter({ hasText: '终端字体' })
      .locator('input');
    await termFont.fill('Consolas');
    await termFont.press('Enter');
    await expect.poll(async () => (await readFont(window))?.family ?? '').toContain('Consolas');
    await termFont.fill('');
    await termFont.press('Enter');
    await expect.poll(async () => (await readFont(window))?.family ?? '').toContain('Cascadia Code');

    // 默认 shell：填 cmd.exe → 新开终端真跑 cmd（横幅文案为证）
    const shellInput = window
      .locator('div.justify-between')
      .filter({ hasText: '默认 shell' })
      .locator('input');
    await shellInput.fill('cmd.exe');
    await shellInput.press('Enter');
    await railButton(window, '终端').click();
    await expect
      .poll(() => window.locator('.xterm').last().textContent(), { timeout: 20_000 })
      .toContain('Microsoft Windows');

    // 非法 shell：新开终端 → 真弹「终端启动失败」反馈（D18 spawn 失败反馈）
    await window.getByRole('tab', { name: '设置' }).click();
    await shellInput.fill('nonexistent-shell-xyz');
    await shellInput.press('Enter');
    await railButton(window, '终端').click();
    await expect.poll(() => dialogs.length).toBeGreaterThan(0);
    expect(dialogs[dialogs.length - 1]).toContain('终端启动失败');
  } finally {
    await app.close();
  }
});

test('设置验收·数据与存储/关于/搜索：恢复标签重启环、重置查磁盘、文件夹、关于真值、搜索过滤', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-acc-data-'));
  const dialogs: string[] = [];
  const launch = (): Promise<App> =>
    electron.launch({
      args: ['.'],
      env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
    });
  let app = await launch();
  const webTabCount = async (instance: App): Promise<number> => {
    const raw = await instance.evaluate(({ BrowserWindow }) => {
      const main = BrowserWindow.getAllWindows().find(w =>
        w.webContents.getURL().includes('shellbench://'),
      );
      if (!main) throw new Error('主窗口不存在');
      return main.webContents.executeJavaScript(
        `window.shellbench.invoke('tabs:get').then(r => JSON.stringify(r))`,
      );
    });
    const tabs = (JSON.parse(raw) as { tabs: Array<{ kind: string }> }).tabs;
    return tabs.filter(t => t.kind === 'web').length;
  };

  try {
    let window = await waitForMainWindow(app);
    window.on('dialog', d => {
      dialogs.push(d.message());
      void d.accept();
    });
    const nav = () => window.getByRole('navigation', { name: '设置分类' });
    await railButton(window, '设置').click();
    await nav().getByRole('button', { name: '数据与存储' }).click();

    // 恢复上次标签：默认关 → 点开 → 开个 web 标签 → 重启真恢复；点关 → 重启真不恢复
    const restore = window.getByRole('switch', { name: '启动时恢复上次标签' });
    await expect(restore).toHaveAttribute('aria-checked', 'false'); // 默认值
    await restore.click();
    await expect(restore).toHaveAttribute('aria-checked', 'true');
    await railButton(window, '网页').click(); // 造一个 web 标签
    // 给标签一个地址（无 url 的空白标签不属于可恢复会话——真实用户也是打开网页再重启）
    await window.getByLabel('地址栏').fill('http://localhost:1/');
    await window.getByLabel('地址栏').press('Enter');
    await expect.poll(() => window.getByLabel('地址栏').inputValue()).toBe('http://localhost:1/');
    // 迟到空白提交守卫的效果断言：1 秒后（竞态窗口已过）地址仍保持——url 不再被清
    await sleep(1200);
    await expect(window.getByLabel('地址栏')).toHaveValue('http://localhost:1/');
    await expect.poll(() => webTabCount(app)).toBe(1);
    await app.close();

    app = await launch();
    window = await waitForMainWindow(app);
    window.on('dialog', d => {
      dialogs.push(d.message());
      void d.accept();
    });
    expect(await webTabCount(app)).toBe(1); // 重启 → 真恢复了

    await railButton(window, '设置').click();
    await nav().getByRole('button', { name: '数据与存储' }).click();
    await window.getByRole('switch', { name: '启动时恢复上次标签' }).click(); // 关掉
    await app.close();

    app = await launch();
    window = await waitForMainWindow(app);
    expect(await webTabCount(app)).toBe(0); // 重启 → 真不恢复

    // 数据文件夹：点「打开文件夹」→ 不弹错 + 磁盘上设置文件真实存在
    await railButton(window, '设置').click();
    await nav().getByRole('button', { name: '数据与存储' }).click();
    const dialogsBefore = dialogs.length;
    await window.getByRole('button', { name: '打开文件夹' }).click();
    await sleep(800);
    expect(dialogs.length).toBe(dialogsBefore); // 无错误弹窗
    const fileOnDisk = await readSettingsFile(userData);
    expect(fileOnDisk).toBeTruthy();

    // 重置设置：先改强调色（点 Rose）→ 两步重置 → **磁盘文件回默认**（文件级效果）
    await nav().getByRole('button', { name: '外观' }).click();
    await window.getByRole('button', { name: '强调色 rose' }).click();
    await expect(window.getByRole('button', { name: '强调色 rose' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await nav().getByRole('button', { name: '数据与存储' }).click();
    await window.getByRole('button', { name: '重置为默认' }).click();
    await window.getByRole('button', { name: '再次点击确认' }).click();
    await expect
      .poll(async () => (await readSettingsFile(userData)).appearance?.accent)
      .toBe('signal'); // 磁盘回默认
    const resetFile = await readSettingsFile(userData);
    expect(resetFile.appearance?.zoom).toBe(100);
    expect(resetFile.terminal?.fontSize).toBe(13);
    expect(resetFile.browser?.maxTabs).toBe(12);
    // UI 同步回默认
    await nav().getByRole('button', { name: '外观' }).click();
    await expect(window.getByRole('button', { name: '强调色 signal' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // 关于：真值渲染（app:info 读出）+ 安全静态
    await nav().getByRole('button', { name: '关于' }).click();
    const infoRaw = await app.evaluate(({ BrowserWindow }) => {
      const main = BrowserWindow.getAllWindows().find(w =>
        w.webContents.getURL().includes('shellbench://'),
      );
      if (!main) throw new Error('主窗口不存在');
      return main.webContents.executeJavaScript(
        `window.shellbench.invoke('app:info').then(r => JSON.stringify(r))`,
      );
    });
    const info = JSON.parse(infoRaw) as { version: string };
    await expect(window.getByText(`v${info.version}`, { exact: true })).toBeVisible();
    await expect(window.getByText('已加固', { exact: true })).toBeVisible();

    // 搜索：真输入过滤分类 + 空态 + 清空恢复
    const search = window.getByLabel('搜索设置');
    await search.fill('终端');
    await expect(nav().getByRole('button', { name: '终端' })).toBeVisible();
    await expect(nav().getByRole('button', { name: '外观' })).toHaveCount(0);
    await search.fill('zzz-没有这种');
    await expect(window.getByText('没有匹配的设置项')).toBeVisible();
    await search.fill('');
    for (const label of ['外观', '编辑器', '终端', '应用', '数据与存储', '关于']) {
      await expect(nav().getByRole('button', { name: label })).toBeVisible();
    }

    // 分类导航真切换（标题跟随）
    await nav().getByRole('button', { name: '应用' }).click();
    await expect(window.getByRole('heading', { name: '应用', level: 2 })).toBeVisible();
    await nav().getByRole('button', { name: '外观' }).click();
    await expect(window.getByRole('heading', { name: '外观', level: 2 })).toBeVisible();
    expect(dialogs).toEqual([]); // 全程无意外弹窗
  } finally {
    await app.close().catch(() => undefined);
  }
});

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

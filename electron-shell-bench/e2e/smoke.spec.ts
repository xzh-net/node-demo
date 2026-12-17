// e2e 冒烟：启动打包形态的壳（构建产物 + dist），验证
// 窗口可见 → IPC 往返 → 设置读写 → hash 路由 → CSP 探针 →（P1）
// 标签体系 → 地址栏导航 → 设置页控件 → 窗口按钮。
// 运行方式：npm run test:e2e（会先 build；直接 npm run e2e 需要已有构建产物）。

import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import type { TabsSnapshot } from '../shared/tab.ts';

function invokeOn(page: Page, channel: string, ...args: unknown[]): Promise<Record<string, unknown>> {
  return page.evaluate(
    ([targetChannel, targetArgs]) => {
      const shellbench = (window as unknown as { shellbench: { invoke: (c: string, ...a: unknown[]) => Promise<Record<string, unknown>> } }).shellbench;
      return shellbench.invoke(targetChannel as string, ...(targetArgs as unknown[]));
    },
    [channel, args] as const,
  );
}

/** 等主窗口：splash（data: URL）先于主窗口出现，firstWindow() 会抓错对象。 */
async function waitForMainWindow(app: ElectronApplication): Promise<Page> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const found = app.windows().find(candidate => candidate.url().startsWith('shellbench://'));
    if (found) return found;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('主窗口（shellbench://）未在 20s 内出现');
}

test('壳全链路：IPC、路由、CSP、标签、设置、窗口按钮', async () => {
  // 独立 userData：不碰真实用户配置，也绕开单实例锁与已有实例的冲突
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-e2e-'));

  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);

    // ── P0 基线 ──
    await expect(window.locator('header.drag-region')).toBeVisible();
    await expect(window.getByText('壳能力自检')).toBeVisible();

    const info = await invokeOn(window, 'app:info');
    expect(info.version).toBe('0.1.0');
    expect(String(info.electron)).toMatch(/^\d+/);

    // 设置读写：update → get 一致（载荷为 { settings, sections }）
    const updated = await invokeOn(window, 'settings:update', {
      appearance: { theme: 'dark' },
    });
    expect(
      (updated as { settings: { appearance: { theme: string } } }).settings.appearance.theme,
    ).toBe('dark');
    const fetched = await invokeOn(window, 'settings:get');
    expect((fetched as { settings: { appearance: { theme: string } } }).settings.appearance.theme).toBe(
      'dark',
    );
    const sections = (fetched as { sections: Array<{ id: string }> }).sections;
    expect(sections.map(section => section.id)).toContain('appearance');
    expect(sections.map(section => section.id)).toContain('browser');

    // hash 路由（限定主导航：首页内容区也有同名快捷链接）
    await window.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '关于' }).click();
    await expect(window.getByText('关于 ShellBench')).toBeVisible();
    expect(new URL(window.url()).hash).toBe('#/about');

    // 生产 CSP 生效验证：script-src 'self' 下内联脚本必须被拒
    const inlineScriptExecuted = await window.evaluate(
      () =>
        new Promise<boolean>(resolve => {
          (window as unknown as { __cspProbe?: boolean }).__cspProbe = false;
          const probe = document.createElement('script');
          probe.textContent = 'window.__cspProbe = true;';
          probe.onload = () =>
            resolve((window as unknown as { __cspProbe?: boolean }).__cspProbe === true);
          probe.onerror = () =>
            resolve((window as unknown as { __cspProbe?: boolean }).__cspProbe === true);
          document.head.appendChild(probe);
          setTimeout(
            () => resolve((window as unknown as { __cspProbe?: boolean }).__cspProbe === true),
            200,
          );
        }),
    );
    expect(inlineScriptExecuted).toBe(false);

    // ── P1：标签体系（决议 D1 混合模型）──
    const initialSnapshot = (await invokeOn(window, 'tabs:get')) as unknown as TabsSnapshot;
    expect(initialSnapshot.tabs.map(tab => `${tab.id}:${tab.kind}`)).toEqual([
      'home:feature',
      'about:feature',
      'settings:feature',
    ]);
    // 此前已点过「关于」导航 → 同步 B 已把 about 激活（行为正确）
    expect(initialSnapshot.activeId).toBe('about');

    // 新建 web 标签（+ 按钮 → tabs:open → 默认 homepage）
    await window.getByLabel('新建标签页').click();
    await expect(window.getByLabel('地址栏')).toBeVisible();
    const afterOpen = (await invokeOn(window, 'tabs:get')) as unknown as TabsSnapshot;
    expect(afterOpen.tabs).toHaveLength(4);
    const webTab = afterOpen.tabs.find(tab => tab.kind === 'web');
    expect(webTab?.url).toContain('example.com');
    expect(afterOpen.activeId).toBe(webTab?.id); // 新标签自动激活

    // 地址栏导航（浏览器:navigate → 归一化 → 加载）
    const addressInput = window.getByLabel('地址栏');
    await addressInput.fill('localhost:5173');
    await addressInput.press('Enter');
    await expect
      .poll(async () => {
        const snapshot = (await invokeOn(window, 'tabs:get')) as unknown as TabsSnapshot;
        return snapshot.tabs.find(tab => tab.kind === 'web')?.url ?? '';
      })
      .toContain('http://localhost:5173');

    // 关闭 web 标签（最后一个标签 = web，其关闭按钮）→ 回落 feature
    await window.getByRole('tab').last().getByRole('button').click();
    const afterClose = (await invokeOn(window, 'tabs:get')) as unknown as TabsSnapshot;
    expect(afterClose.tabs).toHaveLength(3);
    expect(afterClose.activeId).toBe('home');

    // ── P1：设置页（分类导航 + 控件）──
    await window.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '设置' }).click();
    await expect(window.getByText('主题', { exact: true })).toBeVisible();
    await expect(window.getByRole('searchbox', { name: '搜索设置' })).toBeVisible();

    // 搜索过滤
    await window.getByRole('searchbox', { name: '搜索设置' }).fill('快捷键');
    await expect(window.getByRole('button', { name: '快捷键' })).toBeVisible();
    await expect(window.getByRole('button', { name: '外观' })).toHaveCount(0);
    await window.getByRole('searchbox', { name: '搜索设置' }).fill('');
    await window.getByRole('button', { name: '外观' }).click(); // 选中外观分区

    // 枚举控件：切回浅色（同时验证 settings:changed 回推与主题 class）
    await window.getByRole('button', { name: '浅色', exact: true }).click();
    await expect
      .poll(() => window.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(false);

    // 布尔控件：切到「更新」分区，关闭自动检查更新
    await window.getByRole('button', { name: '更新' }).click();
    const autoCheck = window.getByRole('switch', { name: '启动时自动检查更新' });
    await expect(autoCheck).toHaveAttribute('aria-checked', 'true');
    await autoCheck.click();
    await expect(autoCheck).toHaveAttribute('aria-checked', 'false');

    // ── P1：窗口按钮（自绘 WindowControls，决议 D5）──
    await expect(window.getByTestId('window-controls').getByLabel('最小化')).toBeVisible();
    await expect(window.getByTestId('window-controls').getByLabel('最大化')).toBeVisible();
    await expect(window.getByTestId('window-controls').getByLabel('关闭')).toBeVisible();

    // 主进程侧自省
    const version = await app.evaluate(({ app: electronApp }) => electronApp.getVersion());
    expect(version).toBe('0.1.0');

    // F12 开关开发者工具（dev 专属，方案甲：渲染端 keydown → app:toggle-devtools；
    // 生产按 packaged 双重把关不挂监听——回归见 App.tsx 与 shell/index.ts）
    const devtoolsOpened = () =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().some(candidate => candidate.webContents.isDevToolsOpened()),
      );
    await window.keyboard.press('F12');
    await expect.poll(devtoolsOpened).toBe(true);
    await window.keyboard.press('F12');
    await expect.poll(devtoolsOpened).toBe(false);

    // 标题栏自绘菜单（方案①）：菜单标签来自主进程 menu:list（渲染端零硬编码）
    const menus = (await invokeOn(window, 'menu:list')) as unknown as {
      items: Array<{ label: string }>;
    };
    expect(menus.items.map(item => item.label)).toEqual(
      expect.arrayContaining(['文件', '编辑', '视图', '帮助']),
    );
    // 末步点击：弹出原生子菜单（其后的清理只有 app.close，不受原生菜单影响）
    await window.getByText('视图', { exact: true }).click();
  } finally {
    await app.close();
  }
});

// 回归（实测 bug）：开着 web 标签直接关窗口时，TabHost 销毁路径不得访问
// 已销毁对象——Electron 的 'closed' 触发时子视图已随窗口销毁。
test('带 web 标签关闭窗口不产生 uncaughtException', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-close-'));
  const logPath = join(userData, 'logs', 'shellbench.log');

  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);

    // 前置条件：等启动日志真实落盘再继续。
    // 竞态根因（实测）：waitForMainWindow 在 URL 提交时即返回，早于主进程
    // `await load` 之后的启动日志写入；若立即关窗，进程会赶在首次
    // appendFile 之前退出 → 日志文件根本不存在，后续断言对象缺失（间歇性 pending）。
    await expect
      .poll(
        async () => {
          try {
            await readFile(logPath, 'utf8');
            return true;
          } catch {
            return false;
          }
        },
        { timeout: 10_000 },
      )
      .toBe(true);

    await invokeOn(window, 'tabs:open', {}); // 创建真实 WebContentsView 进池
    // 关窗的 IPC 回复随窗口销毁必然丢失——只管发出，接受 reject
    await invokeOn(window, 'window:close').catch(() => undefined);
  } finally {
    try {
      await app.close(); // 进程可能已自行退出（window-all-closed → quit）
    } catch {
      // 已退出属预期
    }
  }

  // 断言：关窗路径不得产生 uncaughtException（失败时输出现场诊断）
  let state = 'pending';
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      const content = await readFile(logPath, 'utf8');
      state = content.includes('[uncaughtException]') ? 'error' : 'clean';
      break;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }

  if (state !== 'clean') {
    try {
      const { readdir } = await import('node:fs/promises');
      const tree = await readdir(userData, { recursive: true }).catch(error => [`<readdir: ${error}>`]);
      console.log('DIAG temp-userData =', userData);
      console.log('DIAG tree =', JSON.stringify(tree));
      try {
        const proc = app.process();
        console.log('DIAG process exitCode =', proc?.exitCode ?? 'running');
      } catch (error) {
        console.log('DIAG process state =', String(error));
      }
    } catch (error) {
      console.log('DIAG failed =', String(error));
    }
  }

  expect(state).toBe('clean');
});

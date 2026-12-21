// e2e 冒烟：启动打包形态的壳（构建产物 + dist），验证
// 窗口可见 → IPC 往返 → 设置读写 → hash 路由 → CSP 探针 →（P1）
// 标签体系 → browser:navigate 通道 → 设置页控件 → 窗口按钮。
// 运行方式：npm run test:e2e（会先 build；直接 npm run e2e 需要已有构建产物）。

import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import type { TabsSnapshot } from '../shared/tab.ts';
import type { DevtoolsState } from '../shared/ipc-map.ts';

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
    await expect(window.locator('time')).toBeVisible(); // 首页只有时钟（定位语已移除）

    const info = await invokeOn(window, 'app:info');
    expect(info.version).toBe('0.1.0');
    expect(String(info.electron)).toMatch(/^\d+/);

    // 状态区已移除（用户裁定 2026-12-21）：标题栏不再显示就绪 LED 与版本芯片
    expect(await window.getByText('就绪', { exact: true }).count()).toBe(0);
    expect(await window.getByText(/^v0\.1\.0$/).count()).toBe(0);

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
    expect(sections.map(section => section.id)).toContain('application');

    // hash 路由（顶栏导航已移除——页面切换唯一入口是标签栏的 feature 标签）
    await window.getByTestId('tab-bar').getByText('设置', { exact: true }).click();
    await expect(window.getByRole('searchbox', { name: '搜索设置' })).toBeVisible();
    expect(new URL(window.url()).hash).toBe('#/settings');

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
      'settings:feature',
    ]);
    // 此前已点过「设置」标签 → activeId 为 settings（同步机制行为正确）
    expect(initialSnapshot.activeId).toBe('settings');

    // 工作台页无按钮 → 竖栏「网页」每次点击开新标签（D12：+ 按钮已移除）
    // 标签栏 = chrome 底色（当前深色阶段应与标题栏同为 graphite-800，与雾底内容形成色阶分隔）
    await expect(window.getByTestId('tab-bar')).toHaveCSS(
      'background-color',
      'rgb(27, 38, 52)',
    );
    // 右侧控件按裁定移除（D12）：⤢ 内容专注、← 返回工作台、+ 新建全部归零
    await expect(window.getByRole('button', { name: '内容专注' })).toHaveCount(0);
    await expect(window.getByRole('button', { name: '返回工作台' })).toHaveCount(0);
    await expect(window.getByLabel('新建标签页')).toHaveCount(0);
    // 浮 chip 间隔（参照目标 UI）：标签底边与标签栏底边留 ≥3px 空隙，不贴底合并
    const stripBox = await window.getByTestId('tab-bar').boundingBox();
    const activeTabBox = await window
      .getByRole('tab')
      .filter({ hasText: '设置' })
      .boundingBox();
    const bottomGap =
      stripBox && activeTabBox
        ? stripBox.y + stripBox.height - (activeTabBox.y + activeTabBox.height)
        : -1;
    expect(bottomGap).toBeGreaterThanOrEqual(3);
    await window.getByRole('tab').getByText('工作台', { exact: true }).click();
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '网页' }).click();
    // web 标签 = 浏览器界面（D12：地址栏行回归，仅 web 标签显示）
    await expect(window.getByLabel('地址栏')).toBeVisible();
    await expect(window.getByLabel('刷新')).toBeVisible();
    // 胶囊搜索栏样式（参照目标 UI）：占位文案 + 输入框外层圆角 full
    await expect(window.getByLabel('地址栏')).toHaveAttribute('placeholder', '搜索或输入网址…');
    await expect(window.getByLabel('地址栏').locator('..')).toHaveCSS('border-radius', '9999px');
    const afterOpen = (await invokeOn(window, 'tabs:get')) as unknown as TabsSnapshot;
    expect(afterOpen.tabs).toHaveLength(3); // 2 feature + 1 web
    const webTab = afterOpen.tabs.find(tab => tab.kind === 'web');
    // D13：默认不再预载示例站——空白新标签页，地址栏为空
    expect(webTab?.url).toBeUndefined();
    expect(webTab?.title).toBe('新标签页');
    await expect(window.getByLabel('地址栏')).toHaveValue('');
    expect(afterOpen.activeId).toBe(webTab?.id); // 新标签自动激活

    // 地址导航通道仍可用（D11 地址栏移除后走 browser:navigate 契约）：
    // 自起本地 HTTP 服务作为导航目标——不依赖外部 dev 服务器存活（环境隔离，评审修正）
    const navServer = createServer((_req, res) => res.end('<html>nav-ok</html>'));
    await new Promise<void>(resolve => navServer.listen(0, resolve));
    const navPort = (navServer.address() as AddressInfo).port;
    try {
      await invokeOn(window, 'browser:navigate', { url: `localhost:${navPort}` });
      await expect
        .poll(async () => {
          const snapshot = (await invokeOn(window, 'tabs:get')) as unknown as TabsSnapshot;
          return snapshot.tabs.find(tab => tab.kind === 'web')?.url ?? '';
        })
        .toContain(`http://localhost:${navPort}`);
    } finally {
      await new Promise<void>(resolve => navServer.close(() => resolve()));
    }

    // 关闭 web 标签（最后一个标签 = web，其关闭按钮）→ 回落 feature
    await window.getByRole('tab').last().getByRole('button').click();
    const afterClose = (await invokeOn(window, 'tabs:get')) as unknown as TabsSnapshot;
    expect(afterClose.tabs).toHaveLength(2); // 只剩 home/settings 两个 feature
    expect(afterClose.activeId).toBe('home');

    // ── P1：设置页（maru 式六分类导航 + 控件，D9）──
    await window.getByTestId('tab-bar').getByText('设置', { exact: true }).click();
    await expect(window.getByText('主题', { exact: true })).toBeVisible();
    await expect(window.getByRole('searchbox', { name: '搜索设置' })).toBeVisible();

    // 分类导航 = maru 非 AI 六分类（顺序敏感；配置变更同步改断言）
    const aside = window.locator('aside');
    await expect(aside.getByRole('button')).toHaveText([
      '外观',
      '编辑器',
      '终端',
      '应用',
      '数据与存储',
      '关于',
    ]);

    // 搜索过滤（快捷键字段已并入「应用」分类）
    await window.getByRole('searchbox', { name: '搜索设置' }).fill('快捷键');
    await expect(aside.getByRole('button', { name: '应用' })).toBeVisible();
    await expect(aside.getByRole('button', { name: '外观' })).toHaveCount(0);
    await window.getByRole('searchbox', { name: '搜索设置' }).fill('');
    await aside.getByRole('button', { name: '外观' }).click(); // 选中外观分类

    // 外观分类字段齐全（对齐 maru：调色板/语言/界面字体为占位，语言 = 中/日/英）
    await expect(window.getByText('主题调色板', { exact: true })).toBeVisible();
    await expect(window.getByText('语言', { exact: true })).toBeVisible();
    await expect(window.getByRole('button', { name: '日本語' })).toBeVisible();
    await expect(window.getByText('界面字体', { exact: true })).toBeVisible();

    // 枚举控件：切回浅色（同时验证 settings:changed 回推与主题 class）
    await window.getByRole('button', { name: '浅色', exact: true }).click();
    await expect
      .poll(() => window.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(false);
    // 浅色阶段：标签栏 = 白色 chrome（与雾底内容形成色阶分隔，地址栏移除后的边界优化）
    await expect(window.getByTestId('tab-bar')).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)',
    );

    // 布尔控件：切到「应用」分类，关闭自动检查更新（原「更新」分区已并入）
    await aside.getByRole('button', { name: '应用' }).click();
    const autoCheck = window.getByRole('switch', { name: '启动时自动检查更新' });
    await expect(autoCheck).toHaveAttribute('aria-checked', 'true');
    await autoCheck.click();
    await expect(autoCheck).toHaveAttribute('aria-checked', 'false');

    // 菜单「关于」的渲染端路径：app:navigate 带 category → 落到设置-关于分类
    await app.evaluate(({ BrowserWindow }) => {
      const main = BrowserWindow.getAllWindows().find(candidate =>
        candidate.webContents.getURL().startsWith('shellbench://'),
      );
      main?.webContents.send('app:navigate', { route: '#/settings', category: 'about' });
    });
    await expect(aside.getByRole('button', { name: '关于' })).toHaveAttribute('aria-current', 'page');
    await expect(window.getByText('版本', { exact: true })).toBeVisible();
    // 原生关于对话框（D9 移除）的全部字段归宿在此：Electron/Chromium/Node.js/V8/操作系统
    await expect(window.getByText('Electron', { exact: true })).toBeVisible();
    await expect(window.getByText('Chromium', { exact: true })).toBeVisible();
    await expect(window.getByText('Node.js', { exact: true })).toBeVisible();
    await expect(window.getByText('V8', { exact: true })).toBeVisible();
    await expect(window.getByText('操作系统', { exact: true })).toBeVisible();

    // ── D12：地址栏仅 web 标签显示（右侧 ⤢/← 与 + 已按裁定移除）──
    await expect(window.getByLabel('地址栏')).toHaveCount(0); // 设置（feature）无地址栏

    // 竖栏「工作台」→ 回 #/（feature 页仍无地址栏）
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '工作台' }).click();
    await expect.poll(() => new URL(window.url()).hash).toBe('#/');
    await expect(window.getByRole('tab').getByText('工作台', { exact: true })).toBeVisible();
    await expect(window.getByLabel('地址栏')).toHaveCount(0);

    // 设置标签可关闭 → 回落工作台 → 竖栏「设置」经 ensureFeature 重开
    await window
      .getByRole('tab')
      .filter({ hasText: '设置' })
      .getByRole('button', { name: '关闭 设置' })
      .click();
    await expect(window.getByRole('tab')).toHaveCount(1); // 只剩工作台
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '设置' }).click();
    await expect(window.getByRole('tab')).toHaveCount(2);
    await expect(window.getByRole('searchbox', { name: '搜索设置' })).toBeVisible();
    await expect(window.getByLabel('地址栏')).toHaveCount(0); // feature 页无地址栏

    // ── P1：窗口按钮（自绘 WindowControls，决议 D5）──
    await expect(window.getByTestId('window-controls').getByLabel('最小化')).toBeVisible();
    await expect(window.getByTestId('window-controls').getByLabel('最大化')).toBeVisible();
    await expect(window.getByTestId('window-controls').getByLabel('关闭')).toBeVisible();

    // 主进程侧自省
    const version = await app.evaluate(({ app: electronApp }) => electronApp.getVersion());
    expect(version).toBe('0.1.0');

    // ── 两通道·层1：调试工具动态绑定（目标=当前激活页；布局记忆交 Electron last-used）──
    const devtoolsOpened = () =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().some(candidate => candidate.webContents.isDevToolsOpened()),
      );
    const devtoolsState = async (): Promise<DevtoolsState> =>
      (await invokeOn(window, 'app:devtools-state')) as unknown as DevtoolsState;
    // openDevTools 异步生效 → 状态断言一律轮询（避免"已请求未就绪"竞态）
    const stateIs = async (expected: DevtoolsState): Promise<void> => {
      await expect.poll(async () => await devtoolsState()).toEqual(expected);
    };

    // a) 宿主 F12（渲染层 keydown 路径，方案甲保留）→ 开在宿主
    await window.keyboard.press('F12');
    await expect.poll(devtoolsOpened).toBe(true);
    expect(await devtoolsState()).toEqual({ open: true, target: 'host' });
    // b) 再按 = 关
    await window.keyboard.press('F12');
    await expect.poll(devtoolsOpened).toBe(false);
    expect(await devtoolsState()).toEqual({ open: false, target: null });

    // c) 开一个 web 标签（竖栏「网页」按钮；show 会聚焦该视图）
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '网页' }).click();
    await expect
      .poll(async () => {
        const snapshot = (await invokeOn(window, 'tabs:get')) as unknown as TabsSnapshot;
        return snapshot.tabs.filter(tab => tab.kind === 'web').length;
      })
      .toBe(1);

    // d) 视图内 F12：向该视图的 webContents 注入按键（等效真实输入，直达
    //    before-input 拦截；不依赖 OS 前台焦点——SendKeys 会打到任意前台应用，弃用）
    const viewInjected = await app.evaluate(({ webContents }) => {
      const all = webContents.getAllWebContents();
      // 视图可能仍在 about:blank（导航未提交）——优先 https，兜底排除宿主/devtools 后的任意 wc
      const view =
        all.find(wc => /^https?:/.test(wc.getURL())) ??
        all.find(
          wc => !wc.getURL().startsWith('shellbench://') && !wc.getURL().startsWith('devtools://'),
        );
      if (!view) return false;
      view.sendInputEvent({ type: 'keyDown', keyCode: 'F12' });
      view.sendInputEvent({ type: 'keyUp', keyCode: 'F12' });
      return true;
    });
    expect(viewInjected).toBe(true);
    await expect.poll(async () => await devtoolsState()).toEqual({ open: true, target: 'web' });

    // e) 接力跟随：调试页开着时切回工作台标签 → 目标自动转移到宿主（切窗体调试页跟着走）
    await window.getByRole('tab').getByText('工作台', { exact: true }).click();
    await expect.poll(async () => await devtoolsState()).toEqual({ open: true, target: 'host' });
    await expect.poll(devtoolsOpened).toBe(true);

    // f) 宿主 F12 收尾关闭（点标签后焦点已回宿主）
    await window.keyboard.press('F12');
    await expect.poll(devtoolsOpened).toBe(false);
    expect(await devtoolsState()).toEqual({ open: false, target: null });

    // ── 层1机制回归：开关 / 重开 / 接力 ──
    // 注：布局记忆（分离/合并的保持）交 Electron last-used 官方机制——
    // 分离态只能由用户真实点 Dock side 产生（程序化 openDevTools 的 undocked/detach
    // 在本环境实测不产生独立窗口、devtools 前端无可用 JS API），无法自动化，
    // 由用户手动验证；证据记录见任务清单。此处只回归机制链路。

    // 清掉 c) 步留下的 web 标签 → 后续新建为全新目标
    await window.getByRole('tab').last().getByRole('button').click();

    // 开 → 关 → 重开（重开路径：不传 mode，交 Electron last-used 恢复用户布局）
    await window.keyboard.press('F12');
    await stateIs({ open: true, target: 'host' });
    await window.keyboard.press('F12');
    await stateIs({ open: false, target: null });
    await window.keyboard.press('F12');
    await stateIs({ open: true, target: 'host' });

    // 新目标（竖栏「网页」新建 web 标签）→ 接力继承
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '网页' }).click();
    await stateIs({ open: true, target: 'web' });

    // ★ 关闭"正被绑定"的 web 标签 → 接力必须回落宿主（评审缺陷：
    // 先销毁目标后 follow 会让 getState 返回 open:false 而早退丢接力）
    await window.getByRole('tab').last().getByRole('button').click();
    await stateIs({ open: true, target: 'host' });

    // 收尾关闭（焦点已随切标签回到宿主）
    await window.keyboard.press('F12');
    await stateIs({ open: false, target: null });

    // ── 缺陷2b 回归：feature 页 keep-alive（切走再切回，页面状态不重置）──
    await window.getByTestId('tab-bar').getByText('设置', { exact: true }).click();
    const search = window.getByRole('searchbox', { name: '搜索设置' });
    await search.fill('临时状态');
    await window.getByRole('tab').getByText('工作台', { exact: true }).click();
    await window.getByTestId('tab-bar').getByText('设置', { exact: true }).click();
    await expect(search).toHaveValue('临时状态'); // 卸载重挂会清空 → 该断言失败即回归
    await search.fill('');

    // 帮助→工作台（app:navigate 事件）：从设置页回工作台页
    await app.evaluate(({ BrowserWindow }) => {
      const main = BrowserWindow.getAllWindows().find(candidate =>
        candidate.webContents.getURL().startsWith('shellbench://'),
      );
      main?.webContents.send('app:navigate', { route: '#/' });
    });
    await expect.poll(() => new URL(window.url()).hash).toBe('#/');
    await expect(window.locator('time')).toBeVisible(); // 回工作台页 = 时钟可见

    // 标题栏自绘菜单（方案①）：顶级菜单五项（用户裁定恢复），
    // menu:list 返回什么，标题栏就渲染什么（渲染端零硬编码）
    const menus = (await invokeOn(window, 'menu:list')) as unknown as {
      items: Array<{ label: string }>;
    };
    expect(menus.items.map(item => item.label)).toEqual(['视图', '帮助']);

    // 帮助子菜单形状锁（D9/D17）：业务导航项（工作台等）已移除、检查更新未回归，
    // 开发者工具全模式可用（dev/生产同形）——结构变化时此断言先行暴露
    const helpItems = await app.evaluate(({ Menu }) => {
      const help = Menu.getApplicationMenu()?.items.find(item => item.label === '帮助');
      return (help?.submenu?.items ?? [])
        .filter(item => item.type !== 'separator')
        .map(item => item.label);
    });
    expect(helpItems).toEqual(['切换开发人员工具', '关于']);

    // 放大快捷键回归（根因与实测见 开发规范 §9）：三组加速器必须显式保留。
    // D18：zoom 项改自定义（settings.zoom 单一事实源）——role 已移除，按 label + accelerator 断言；
    // 合成键盘事件到不了菜单加速器管线（e2e 实测），只能断言配置存在性。
    const viewItems = await app.evaluate(({ Menu }) => {
      const view = Menu.getApplicationMenu()?.items.find(item => item.label === '视图');
      return (view?.submenu?.items ?? []).map(item => ({
        label: item.label ?? '',
        accel: item.accelerator ?? '',
      }));
    });
    expect(viewItems.map(item => item.label)).toEqual(
      expect.arrayContaining(['放大', '缩小', '恢复默认缩放']),
    );
    expect(viewItems.map(item => item.accel)).toEqual(
      expect.arrayContaining([
        'CommandOrControl+Plus',
        'CommandOrControl+=',
        'CommandOrControl+numadd',
        'CommandOrControl+numsub',
      ]),
    );

    // 界面缩放（D18）：settings 单一事实源——update 应用 zoomFactor、菜单放大回写同一 store
    const hostZoom = (): Promise<number> =>
      app.evaluate(({ BrowserWindow }) =>
        Math.round(BrowserWindow.getAllWindows()[0].webContents.getZoomFactor() * 100),
      );
    await invokeOn(window, 'settings:update', { appearance: { zoom: 125 } });
    await expect.poll(hostZoom).toBe(125);
    await app.evaluate(({ Menu }) => {
      const view = Menu.getApplicationMenu()?.items.find(item => item.label === '视图');
      view?.submenu?.items.find(item => item.label === '放大')?.click?.();
    });
    await expect.poll(hostZoom).toBe(135); // 菜单与设置同源回写
    const zoomed = (await invokeOn(window, 'settings:get')) as unknown as {
      settings: { appearance: { zoom: number } };
    };
    expect(zoomed.settings.appearance.zoom).toBe(135);
    await invokeOn(window, 'settings:update', { appearance: { zoom: 999 } }); // 越界夹紧
    await expect
      .poll(async () => {
        const s = (await invokeOn(window, 'settings:get')) as unknown as {
          settings: { appearance: { zoom: number } };
        };
        return s.settings.appearance.zoom;
      })
      .toBe(200);
    await invokeOn(window, 'settings:update', { appearance: { zoom: 100 } }); // 收尾复位
    await expect.poll(hostZoom).toBe(100);
    // 末步点击：帮助 → 直弹二级子菜单（切换开发人员工具 + 关于，全模式同形，无三级；
    // 业务导航项已随 D9 移除，检查更新入口暂未回归）其后清理只有 app.close
    await window.getByText('帮助', { exact: true }).click();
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

  expect(state).toBe('clean');
});

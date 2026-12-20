// e2e：左侧竖栏（方案 A 机制化模仿，计划 Task 2）。
// 独立 userData，不碰真实配置；RED 阶段 Rail 尚不存在，以下断言必须失败。

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';
import { waitForMainWindow } from './helpers.ts';

test('左竖栏：60px 宽、工作台/设置可点导航、设置钉底', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-rail-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);

    // 结构：nav[data-testid="rail"] 可见且宽度 = RAIL_WIDTH（60）
    const rail = window.locator('nav[data-testid="rail"]');
    await expect(rail).toBeVisible();
    const box = await rail.boundingBox();
    expect(box?.width).toBe(60);

    // 真项：工作台（有 route）与设置（钉底 = 竖栏最后一个按钮）
    await expect(rail.getByRole('button', { name: '工作台' })).toBeVisible();
    const settingsButton = rail.getByRole('button', { name: '设置' });
    await expect(settingsButton).toBeVisible();
    await expect(rail.getByRole('button').last()).toHaveAccessibleName(/设置/);
    // 竖栏项清单（微调：去掉对话/文件占位项）——顺序敏感，配置变更同步改此断言
    await expect(rail.getByRole('button')).toHaveText(['工作台', '网页', '终端', '设置']);

    // 点「设置」→ hash + 设置页可见（语义同 TabBar：置 hash + 激活 feature 标签）
    await settingsButton.click();
    await expect.poll(() => new URL(window.url()).hash).toBe('#/settings');
    await expect(window.getByRole('searchbox', { name: '搜索设置' })).toBeVisible();

    // 点「工作台」→ 回首页
    await rail.getByRole('button', { name: '工作台' }).click();
    await expect.poll(() => new URL(window.url()).hash).toBe('#/');
    // 工作台页 = 只有实时时钟（微调：Logo/定位语/按钮/页脚功能全部移除）
    const clock = window.locator('time');
    await expect(clock).toBeVisible();
    await expect(clock).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
    await expect(window.getByText('通用 Electron 桌面应用壳')).toHaveCount(0);
    await expect(window.getByRole('button', { name: '新建标签', exact: true })).toHaveCount(0);
    await expect(rail.getByRole('button', { name: '工作台' })).toHaveAttribute('aria-pressed', 'true');

    // 状态镜像（评审修复）：切到 web 标签后 hash 不变，但竖栏不得残留 feature 高亮——
    // 激活态以主进程 activeId 为准（TabBar 同则），否则竖栏谎称"当前就在这页"
    await window.locator('nav[data-testid="rail"]').getByRole('button', { name: '网页' }).click();
    await expect(rail.getByRole('button', { name: '工作台' })).toHaveAttribute('aria-pressed', 'false');
    await expect(rail.getByRole('button', { name: '设置' })).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await app.close();
  }
});

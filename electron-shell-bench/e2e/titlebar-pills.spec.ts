// e2e：顶栏占位条——双 pill + ⌘ 按钮（计划 Task 3）。
// 独立 userData；RED 阶段 TitlebarPills 尚不存在，以下断言必须失败。

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';
import { waitForMainWindow } from './helpers.ts';

test('顶栏占位条：双 pill 可开合下拉、⌘ 入口在 logo 槽右侧', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-pills-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    const header = window.locator('header.drag-region');

    // 两个 pill 存在，且位于 logo 槽（60px）右侧
    const pillDefault = header.getByRole('button', { name: /Default/ });
    const pillModel = header.getByRole('button', { name: /选型/ });
    await expect(pillDefault).toBeVisible();
    await expect(pillModel).toBeVisible();
    const box = await pillDefault.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(60);

    // ⌘ 按钮（命令面板占位入口）存在
    await expect(header.getByRole('button', { name: '命令面板（占位）' })).toBeVisible();

    // 下拉开合：点 pill → 占位菜单项可见；Escape → 关闭
    await pillDefault.click();
    await expect(window.getByText('占位操作 A')).toBeVisible();
    await window.keyboard.press('Escape');
    await expect(window.getByText('占位操作 A')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

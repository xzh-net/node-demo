// e2e：顶栏占位条——单 pill「工作空间」+ ⌘ 按钮（计划 Task 3，微调轮：双 pill 收敛为单 pill）。
// 独立 userData；RED 阶段工作空间 pill 尚不存在，以下断言必须失败。
// 菜单为纯占位：切换只动勾选（纯前端状态），新建/重命名/删除仅出现、点击即收起。

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';
import { waitForMainWindow } from './helpers.ts';

test('顶栏占位条：工作空间菜单结构 + 勾选切换 + Esc 关闭 + ⌘ 入口', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-pills-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    const header = window.locator('header.drag-region');

    // 单 pill「工作空间」，位于 logo 槽（60px）右侧；旧双 pill（Default/选型）不得残留
    const pill = header.getByRole('button', { name: /工作空间/ });
    await expect(pill).toBeVisible();
    const box = await pill.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(60);
    await expect(header.getByRole('button', { name: /Default/ })).toHaveCount(0);
    await expect(header.getByRole('button', { name: /选型/ })).toHaveCount(0);

    // ⌘ 按钮（命令面板占位入口）存在
    await expect(header.getByRole('button', { name: '命令面板（占位）' })).toBeVisible();

    // 菜单结构：两个占位工作空间（默认勾选）+ 分隔线 + 新建/重命名/删除
    await pill.click();
    const menu = window.getByRole('menu', { name: '工作空间菜单' });
    await expect(menu).toBeVisible();
    const defaultItem = menu.getByRole('menuitemradio', { name: /默认/ });
    const altItem = menu.getByRole('menuitemradio', { name: /备选/ });
    await expect(defaultItem).toHaveAttribute('aria-checked', 'true');
    await expect(altItem).toHaveAttribute('aria-checked', 'false');
    await expect(menu.getByRole('menuitem', { name: '新建…' })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: '重命名…' })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /删除/ })).toBeVisible();

    // 切换：点「备选」→ 勾选移动（纯前端状态，无持久化）并收起菜单
    await altItem.click();
    await expect(menu).toHaveCount(0);
    await pill.click();
    await expect(menu.getByRole('menuitemradio', { name: /备选/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(menu.getByRole('menuitemradio', { name: /默认/ })).toHaveAttribute(
      'aria-checked',
      'false',
    );

    // Escape 关闭
    await window.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  } finally {
    await app.close();
  }
});

// e2e：快速访问弹框（⌘ 触发，复刻目标 UI 的命令面板效果）。
// 独立 userData；RED 阶段组件尚不存在，以下断言必须失败。

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';
import { waitForMainWindow } from './helpers.ts';

test('快速访问：打开聚焦、过滤、键盘执行、Esc/遮罩关闭、空态', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'shellbench-quick-'));
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SHELLBENCH_USER_DATA_DIR: userData },
  });

  try {
    const window = await waitForMainWindow(app);
    const trigger = window.getByRole('button', { name: '快速访问' });
    const dialog = window.getByRole('dialog', { name: '快速访问' });

    // 悬停提示：触发按钮带 title
    await expect(trigger).toHaveAttribute('title', /.+/);

    // 打开：弹框出现 + 输入框自动聚焦 + 分组项与右侧提示可见
    await trigger.click();
    await expect(dialog).toBeVisible();
    const input = dialog.getByRole('combobox');
    await expect(input).toBeFocused();
    await expect(dialog.getByRole('option', { name: /打开设置/ })).toBeVisible();
    await expect(dialog.getByRole('option', { name: /打开历史/ })).toBeVisible();
    await expect(dialog.getByText('外观 / 窗口 / 更新…')).toBeVisible(); // 右侧提示常显
    // D24（用户标注截图裁定）：移除「新建标签」「关闭当前标签」两条命令
    await expect(dialog.getByRole('option', { name: /新建标签/ })).toHaveCount(0);
    await expect(dialog.getByRole('option', { name: /关闭当前标签/ })).toHaveCount(0);

    // 过滤：输入"主题"只剩切换主题；"新建"搜不到（移除项过滤层也锁死），清空恢复
    await input.fill('主题');
    await expect(dialog.getByRole('option', { name: /切换主题/ })).toBeVisible();
    await input.fill('新建');
    await expect(dialog.getByText('无匹配命令')).toBeVisible();
    await input.fill('');

    // 键盘流：↓↓ 到「打开历史」（移除后第3项）→ Enter 执行并关闭 → 标签数 2→3
    await input.press('ArrowDown');
    await input.press('ArrowDown');
    await input.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(window.getByTestId('tab-bar').getByRole('tab')).toHaveCount(3);

    // Esc 关闭
    await trigger.click();
    await expect(dialog).toBeVisible();
    await window.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    // 点遮罩关闭
    await trigger.click();
    await expect(dialog).toBeVisible();
    await window.getByTestId('palette-scrim').click({ position: { x: 4, y: 4 } });
    await expect(dialog).toHaveCount(0);
  } finally {
    await app.close();
  }
});

// e2e 共享助手：供新增 spec 使用。
// smoke.spec 保留自带副本不改——零回归优先（计划 Task 2 Ruling）。
import type { ElectronApplication, Page } from '@playwright/test';

/** 等主窗口：splash（data: URL）先于主窗口出现，firstWindow() 会抓错对象。 */
export async function waitForMainWindow(app: ElectronApplication): Promise<Page> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const found = app.windows().find(candidate => candidate.url().startsWith('shellbench://'));
    if (found) return found;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('主窗口（shellbench://）未在 20s 内出现');
}

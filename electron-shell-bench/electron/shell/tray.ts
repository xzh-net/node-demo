// 托盘（P1 商用补齐）：
// - 回调式设计：tray 模块不持有窗口引用，只通过 TrayHost 回调动作
// - 创建/销毁完全由 settings.window.closeBehavior 驱动（'tray' 才存在），
//   退出时随 app 销毁，不留残影
// - 图标在运行时生成 PNG（无外部资源依赖；颜色与主题对齐 #3b82f6）

import { Menu, Tray, app, nativeImage } from 'electron';
import { join } from 'node:path';
import type { AppSettings } from '../../shared/settings.ts';
import { logWarn } from './logging.ts';

export interface TrayHost {
  showMainWindow(): void;
  quit(): void;
}

let tray: Tray | null = null;

function createTray(host: TrayHost): Tray {
  // 托盘图标与应用图标同源（assets/icon.png），缩到 16px
  const icon = nativeImage
    .createFromPath(join(app.getAppPath(), 'assets', 'icon.png'))
    .resize({ width: 16, height: 16 });
  const instance = new Tray(icon);
  instance.setToolTip('ShellBench');
  instance.setContextMenu(
    Menu.buildFromTemplate([
      { label: '显示主窗口', click: () => host.showMainWindow() },
      { type: 'separator' },
      { label: '退出 ShellBench', click: () => host.quit() },
    ]),
  );
  instance.on('click', () => host.showMainWindow());
  return instance;
}

/** 按设置同步托盘存在性（boot 与每次 settings:changed 都调用；幂等）。 */
export function syncTrayToSettings(settings: AppSettings, host: TrayHost): void {
  const shouldExist = settings.window.closeBehavior === 'tray';
  try {
    if (shouldExist && !tray) {
      tray = createTray(host);
    } else if (!shouldExist && tray) {
      tray.destroy();
      tray = null;
    }
  } catch (error) {
    // 托盘失败不致命（例如受限环境），记录后降级为无托盘
    logWarn('tray', String(error));
    tray = null;
  }
}

/** 托盘当前是否激活（createShell 的 close 拦截据此判断）。 */
export function isTrayActive(): boolean {
  return tray !== null;
}

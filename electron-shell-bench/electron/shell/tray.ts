// 托盘（P1 商用补齐）：
// - 回调式设计：tray 模块不持有窗口引用，只通过 TrayHost 回调动作（-g 模式思想）
// - 创建/销毁完全由 settings.window.closeBehavior 驱动（'tray' 才存在），
//   退出时随 app 销毁，不留残影
// - 图标在运行时生成 PNG（无外部资源依赖；颜色与主题对齐 #3b82f6）

import { Menu, Tray, nativeImage } from 'electron';
import { deflateSync, crc32 } from 'node:zlib';
import type { AppSettings } from '../../shared/settings.ts';
import { logWarn } from './logging.ts';

export interface TrayHost {
  showMainWindow(): void;
  quit(): void;
}

let tray: Tray | null = null;

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])) >>> 0, 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

/** 16×16 RGBA 图标：蓝色圆角块 + 深色描边（纯代码生成，零资源文件）。 */
function buildTrayIconPng(): Buffer {
  const size = 16;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA

  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter: none
    for (let x = 0; x < size; x += 1) {
      const offset = rowStart + 1 + x * 4;
      const corner = (x === 0 || x === size - 1) && (y === 0 || y === size - 1);
      const border = x === 0 || x === size - 1 || y === 0 || y === size - 1;
      if (corner) {
        raw.writeUInt32BE(0x00000000, offset); // 四角透明
      } else if (border) {
        raw.writeUInt32BE(0x1d4ed8ff, offset); // 深蓝描边
      } else {
        raw.writeUInt32BE(0x3b82f6ff, offset); // 主体蓝
      }
    }
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createTray(host: TrayHost): Tray {
  const icon = nativeImage.createFromBuffer(buildTrayIconPng());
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
